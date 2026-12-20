// 演示宿主 AI 调用层：调用模型并向 FlowChart.apply 提交结构化操作。
// 正式宿主的工具循环与提示词见桌面应用。
import { computed, ref, watch } from "vue";
import type { AIFlowOp, FlowChart } from "@silkio/flowchart";
import { AI_CONFIG_KEY, isOpsStream, loadAIConfig } from "../lib/ai";
import type { AIConfig, ChatMessage, PendingReply } from "../lib/ai";

export function useFlowChartAI(getFlowChart: () => FlowChart | null) {
  // 历史消息保留在内存，不随单次对话丢失
  const messages = ref<ChatMessage[]>([]);
  // 进行中的回复：流式增量实时更新，完成后并入 messages
  const pending = ref<PendingReply | null>(null);
  const busy = ref(false);
  const sidebarOpen = ref(true);
  const settingsOpen = ref(false);
  const prompt = ref("");
  const config = ref<AIConfig>(loadAIConfig());
  const ready = computed(
    () => !!(config.value.baseURL && config.value.apiKey && config.value.model),
  );

  // 配置变更后自动落盘：侧边栏以草稿编辑，点「保存」写回 config（含初始化载入），
  // 此处统一持久化到 localStorage，组件内不直接触达存储
  watch(config, (value) => {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(value));
    }
  });

  // 当前请求的中止控制器：停止按钮 abort 它以同时中断 fetch 与流式读取
  let abort: AbortController | null = null;
  let seq = 0;
  // 每次发送 / 切换文档递增：让切换后迟到的 AI 结果与对话不落到新画布上
  let generation = 0;

  function append(message: Omit<ChatMessage, "id">) {
    messages.value.push({ ...message, id: ++seq });
  }

  // 浏览器直连要求服务端允许 CORS，否则需经本地代理转发
  const fetchMessage = async (prompt: string): Promise<string> => {
    const { baseURL, apiKey, model, format } = config.value;
    if (!baseURL || !apiKey || !model) {
      throw new Error("请先点击侧边栏齿轮配置 AI 服务");
    }
    return format === "anthropic"
      ? fetchAnthropicStream({ baseURL, apiKey, model }, prompt)
      : fetchOpenAIStream({ baseURL, apiKey, model }, prompt);
  };

  // OpenAI Chat Completions 兼容格式（默认）：SSE 解析 choices[0].delta，
  // 思考过程取 reasoning_content / reasoning
  async function fetchOpenAIStream(
    cfg: { baseURL: string; apiKey: string; model: string },
    prompt: string,
  ): Promise<string> {
    const ac = new AbortController();
    abort = ac;
    const res = await fetch(cfg.baseURL.replace(/\/+$/, "") + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      signal: ac.signal,
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
        stream: true,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `AI 服务请求失败（HTTP ${res.status}）${text ? `：${text.slice(0, 160)}` : ""}`,
      );
    }
    // 服务端不支持流式（或 responses 为一次性 JSON）：读取完整 message
    if (!res.body) {
      const json = await res.json();
      const msg = json?.choices?.[0]?.message;
      const p = pending.value;
      if (p) {
        const think = msg?.reasoning_content ?? msg?.reasoning;
        if (typeof think === "string" && think) p.reasoning = think;
      }
      if (typeof msg?.content !== "string" || !msg.content) {
        throw new Error("AI 服务返回内容为空");
      }
      return msg.content;
    }

    // SSE 流式解析：逐 delta 分离思考（reasoning）与答案（content）
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let raw = "";
    let content = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      buf += chunk;
      // 仅留一份原文用于「服务端忽略 stream 参数」的兜底解析，做长度上限保护
      if (raw.length < 200_000) raw += chunk;
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const s = line.trim();
        if (!s.startsWith("data:")) continue;
        const payload = s.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const delta = JSON.parse(payload)?.choices?.[0]?.delta;
          if (!delta) continue;
          const p = pending.value;
          const think = delta.reasoning_content ?? delta.reasoning;
          if (typeof think === "string" && think && p) p.reasoning += think;
          if (typeof delta.content === "string" && delta.content) {
            content += delta.content;
            if (p) p.content = content;
          }
        } catch {
          // 忽略无法解析的行（心跳/注释等）
        }
      }
    }
    if (!content) {
      // 部分网关会忽略 stream 参数直接返回完整 chat/completions JSON
      try {
        const msg = JSON.parse(raw.trim())?.choices?.[0]?.message;
        if (typeof msg?.content === "string" && msg.content) {
          const p = pending.value;
          const think = msg.reasoning_content ?? msg.reasoning;
          if (typeof think === "string" && think && p) p.reasoning = think;
          return msg.content;
        }
      } catch {
        // 落到统一报错
      }
      throw new Error("AI 服务返回内容为空");
    }
    return content;
  }

  // Anthropic Messages 原生格式：baseURL 需含 /v1（如 https://api.anthropic.com/v1），
  // 端点为 baseURL + /messages；鉴权用 x-api-key + anthropic-version 头。
  // 浏览器直连官方 API 必须显式声明 anthropic-dangerous-direct-browser-access 才允许
  // CORS。扩展思考（thinking）要求固定 temperature=1 且按模型逐个开启，此处不默认
  // 发送——Anthropic 模式下思考过程为空，仅答案文本流式展示
  async function fetchAnthropicStream(
    cfg: { baseURL: string; apiKey: string; model: string },
    prompt: string,
  ): Promise<string> {
    const ac = new AbortController();
    abort = ac;
    const res = await fetch(cfg.baseURL.replace(/\/+$/, "") + "/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      signal: ac.signal,
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: 8192,
        temperature: 0.3,
        messages: [{ role: "user", content: prompt }],
        stream: true,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `AI 服务请求失败（HTTP ${res.status}）${text ? `：${text.slice(0, 160)}` : ""}`,
      );
    }
    // 服务端不支持流式（一次性 JSON）：content 数组按块类型分离思考与答案
    if (!res.body) {
      const json = await res.json();
      const blocks: Array<{ type: string; text?: string; thinking?: string }> =
        json?.content ?? [];
      const p = pending.value;
      if (p) {
        p.reasoning = blocks
          .filter((b) => b.type === "thinking")
          .map((b) => b.thinking ?? "")
          .join("");
      }
      const content = blocks
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("");
      if (!content) throw new Error("AI 服务返回内容为空");
      if (p) p.content = content;
      return content;
    }

    // SSE 流式解析：content_block_delta 事件按 delta.type 分离
    // 思考（thinking_delta）与答案（text_delta）
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let content = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const s = line.trim();
        if (!s.startsWith("data:")) continue;
        const payload = s.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const event = JSON.parse(payload);
          if (event?.type !== "content_block_delta" || !event.delta) continue;
          const delta = event.delta;
          const p = pending.value;
          if (delta.type === "thinking_delta" && delta.thinking && p) {
            p.reasoning += delta.thinking;
          } else if (delta.type === "text_delta" && delta.text) {
            content += delta.text;
            if (p) p.content = content;
          }
        } catch {
          // 忽略无法解析的行（ping/心跳等）
        }
      }
    }
    if (!content) throw new Error("AI 服务返回内容为空");
    return content;
  }

  // 演示用单轮结构化输出；仅解析 JSON 后交给 FlowChart.apply，不负责正式工具循环
  async function send() {
    if (busy.value) return;
    const text = prompt.value.trim();
    if (!text) return;
    // 未配置 AI 服务：展开侧边栏并直接打开设置
    if (!ready.value) {
      sidebarOpen.value = true;
      settingsOpen.value = true;
      return;
    }
    const flowchart = getFlowChart();
    if (!flowchart) return;

    // 标记本次请求：切换/新建文档会递增 generation，使迟到的结果被丢弃
    const gen = ++generation;
    prompt.value = "";
    append({ role: "user", text });
    busy.value = true;
    pending.value = { reasoning: "", content: "" };
    try {
<<<<<<< HEAD
      // 历史上下文：只回传 user 指令与 assistant 文本回答；error 消息与操作
      // JSON（编辑类输出的 ops，已由 apply 执行）不进入对话流
      const history = messages.value
        .filter(
          (m) =>
            (m.role === "user" || m.role === "assistant") &&
            !!m.text.trim() &&
            !(m.role === "assistant" && isOpsStream(m.text)),
        )
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.text,
        }));
      const selectedRefs = flowchart.getSelectedNodeRefs();
      const selectedEdges = flowchart.getSelectedEdgeRefs();
      const selectionContext = [
        selectedRefs.length
          ? `当前选中节点：${selectedRefs.map((n) => `「${n.text}」（id: ${n.id}）`).join("、")}`
          : "当前未选中节点",
        selectedEdges.length
          ? `当前选中连线：${selectedEdges
              .map((e) => {
                const ends = `从 ${e.from} 到 ${e.to}`;
                return e.text ? `「${ends}，标签「${e.text}」」（id: ${e.id}）` : `「${ends}」（id: ${e.id}）`;
              })
              .join("、")}`
          : "当前未选中连线",
      ].join("\n");
      const basePrompt =
        `用户需求：${text}\n当前流程图：${JSON.stringify(flowchart.toJSON())}\n${selectionContext}` +
        '仅输出结构化参数 {"ops":[...]}，不输出 markdown。ops 内每项只允许：\n' +
        '- {"op":"render","graph":{"nodes":[{"id":"a","text":"开始"}],"edges":[{"from":"a","to":"b"}]}}（生成/重构整图）\n' +
        '- {"op":"createNode","ref":"节点id或文字","dir":"top|right|bottom|left","text":"新节点文字","shape":可选}\n' +
        '- {"op":"updateEdge","ref":"连线id或{"from":"a","to":"b","text":可选}","from":可选,"to":可选,"text":"新标签"}\n' +
        '- {"op":"replaceShape","ref":"...","shape":"rect|diamond|ellipse|parallelogram|hexagon|database"}\n' +
        '- {"op":"setNodeText","ref":"...","text":"新文字"}\n' +
        '- {"op":"style","ref":"...","style":{"fill":"#fef3c7","stroke":"#f59e0b"}}（节点外观，属性可选 fill/stroke/lineWidth/color/fontSize/fontFamily）\n' +
        '- {"op":"removeNode","ref":"..."}（用户说"选中的节点"时用上面「当前选中节点」的 id 或文字作 ref）\n' +
        '- {"op":"removeEdge","ref":"连线id或{"from":"a","to":"b"}"}（用户说"选中的连线"时可用上面「当前选中连线」的信息定位）\n' +
        '- {"op":"layout"}（整图重排为程序布局）\n' +
        '- {"op":"undo"}（撤销最近一次变更，可连用多次）\n' +
        '- {"op":"redo"}（重做最近一次被撤销的变更）\n' +
        '- {"op":"selection"}（只读：返回当前选中的节点/连线）\n' +
        '- {"op":"history"}（只读：返回历史操作记录）\n' +
        '- {"op":"answer","text":"回答内容"}（无需改图时的回答）\n' +
        '编辑类操作不能与 undo/redo 混用；增量操作不能与 render/layout 混用。';
      // 自愈循环：输出解析失败 / apply 校验或执行报错时，把错误回传给模型再修一轮，
      // 最多 MAX_REPAIR_ROUNDS 轮；轮次进度实时写进进行中消息
      const MAX_REPAIR_ROUNDS = 3;
      // 宽容解析：模型偶尔会把 JSON 包进 ```json 围栏或前后加说明文字，
      // 依次尝试 整体解析 → 围栏内解析 → 首个 { 到末个 } 的子串解析
      const extractJson = (t: string): unknown => {
        const attempts = [t];
        const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
        if (fence?.[1]) attempts.push(fence[1]);
        const start = t.indexOf("{");
        const end = t.lastIndexOf("}");
        if (start >= 0 && end > start) attempts.push(t.slice(start, end + 1));
        for (const attempt of attempts) {
          try {
            return JSON.parse(attempt);
          } catch {
            // 尝试下一种提取方式
          }
        }
        return undefined;
      };
      const convo = [...history];
      let result: Awaited<ReturnType<FlowChart["apply"]>> | null = null;
      for (let round = 0; ; round++) {
        const input = await fetchMessage(round === 0 ? basePrompt : "按上述修正要求重新输出。", convo);
        if (gen !== generation) return;
        // 控制台留存模型原始输出：apply 校验报错（如"包含不支持的字段"）时，
        // 可对照这里看到 AI 实际返回了什么 ops
        console.info("[ai] 模型原始输出", input);
        const raw = extractJson(input);
        const ops = (raw as { ops?: unknown } | undefined)?.ops;
        const parseProblem =
          raw === undefined
            ? '你的输出无法解析为 JSON。只输出 {"ops":[...]}，不要 markdown 或说明文字。'
            : !Array.isArray(ops)
              ? '输出缺少 ops 数组。只输出 {"ops":[...]}。'
              : "";
        convo.push({ role: "assistant", content: input });
        if (!parseProblem) {
          try {
            result = await flowchart.apply(ops as AIFlowOp[]);
            break;
          } catch (e) {
            if (round >= MAX_REPAIR_ROUNDS || gen !== generation) throw e;
            const msg = e instanceof Error ? e.message : String(e);
            if (pending.value) pending.value.content = `第 ${round + 1} 轮修正：${msg}`;
            convo.push({
              role: "user",
              content: `上一次输出的操作执行失败：${msg}。请修正 ops 后重新输出完整的 {"ops":[...]}，只输出 JSON。`,
            });
          }
        } else {
          if (round >= MAX_REPAIR_ROUNDS || gen !== generation) {
            append({ role: "error", text: "演示助手需要结构化 JSON 操作" });
            return;
          }
          if (pending.value) pending.value.content = `第 ${round + 1} 轮修正：输出格式`;
          convo.push({ role: "user", content: parseProblem });
        }
=======
      const input = await fetchMessage(
        `用户需求：${text}\n当前流程图：${JSON.stringify(flowchart.toJSON())}\n` +
          '仅输出结构化参数 {"ops":[...]}，不输出 markdown。ops 内每项只允许：\n' +
          '- {"op":"render","graph":{"nodes":[{"id":"a","text":"开始"}],"edges":[{"from":"a","to":"b"}]}}（生成/重构整图）\n' +
          '- {"op":"createNode","ref":"节点id或文字","dir":"top|right|bottom|left","text":"新节点文字","shape":可选}\n' +
          '- {"op":"updateEdge","ref":{"from":"a","to":"b","text":可选},"from":可选,"to":可选,"text":"新标签"}\n' +
          '- {"op":"replaceShape","ref":"...","shape":"rect|diamond|ellipse|parallelogram|hexagon|database"}\n' +
          '- {"op":"setNodeText","ref":"...","text":"新文字"}\n' +
          '- {"op":"style","ref":"...","style":{"fill":"#fef3c7","stroke":"#f59e0b"}}（节点外观，属性可选 fill/stroke/lineWidth/color/fontSize/fontFamily）\n' +
          '- {"op":"removeNode","ref":"..."}\n' +
          '- {"op":"removeEdge","ref":"连线id或{"from":"a","to":"b"}"}\n' +
          '- {"op":"layout"}（整图重排为程序布局）\n' +
          '- {"op":"selection"}（只读：返回当前选中节点）\n' +
          '- {"op":"history"}（只读：返回历史操作记录）\n' +
          '- {"op":"answer","text":"回答内容"}（无需改图时的回答）\n' +
          '编辑类操作不能与 undo/redo 混用；增量操作不能与 render/layout 混用。',
      );
      if (gen !== generation) return;
      let raw: unknown;
      try {
        raw = JSON.parse(input);
      } catch {
        append({ role: "error", text: "演示助手需要结构化 JSON 操作" });
        return;
>>>>>>> parent of 807181d (feat: 新增 ELK 自动布局能力及相关功能)
      }
      if (gen !== generation || !result) return;
      const reasoning = pending.value?.reasoning || undefined;
      pending.value = null;
      append({
        role: "assistant",
        // 有回答就展示回答；改图/撤销/重做无回答时以反馈链说明执行结果
        text: result.answer ?? (result.applied ? "" : "（未产生任何操作）"),
        steps: result.steps.length ? result.steps : undefined,
        reasoning,
      });
    } catch (e) {
      if (gen !== generation) return;
      const partial = pending.value?.content ?? "";
      const reasoning = pending.value?.reasoning || undefined;
      pending.value = null;
      // 用户主动停止：不算错误，保留已流式产生的部分回答
      if (e instanceof DOMException && e.name === "AbortError") {
        append({
          role: "assistant",
          text: partial && !isOpsStream(partial) ? partial : "（已停止生成）",
          reasoning,
        });
      } else {
        append({
          role: "error",
          text: e instanceof Error ? e.message : String(e),
        });
      }
    } finally {
      // 旧文档的异步收尾不能重置新文档的会话状态
      if (gen === generation) {
        busy.value = false;
        pending.value = null;
        abort = null;
      }
    }
  }

  function stop() {
    abort?.abort();
  }

  // 切换/新建文档：中止进行中的生成并清空对话，避免旧文档回复污染新画布
  function reset() {
    generation++;
    abort?.abort();
    abort = null;
    busy.value = false;
    pending.value = null;
    messages.value = [];
    prompt.value = "";
  }

  function clear() {
    if (busy.value) return;
    messages.value = [];
  }

  function toggleSettings() {
    settingsOpen.value = !settingsOpen.value;
  }

  function toggleSidebar() {
    sidebarOpen.value = !sidebarOpen.value;
  }

  return {
    messages,
    pending,
    busy,
    sidebarOpen,
    settingsOpen,
    prompt,
    config,
    ready,
    send,
    stop,
    clear,
    reset,
    toggleSettings,
    toggleSidebar,
  };
}
