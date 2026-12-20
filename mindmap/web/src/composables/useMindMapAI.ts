// 演示宿主 AI 调用层：调用模型并直接向 MindMap.ai.apply 提交结构化操作。
// 正式宿主的工具循环与提示词见桌面应用；浏览器直连要求服务端允许 CORS。
import { computed, ref, watch } from "vue";
import type { AIEditStep, AIMindMapOp, MindMap } from "@silkio/mindmap";
import { AI_CONFIG_KEY, isOpsStream, loadAIConfig } from "../lib/ai";
import type { AIConfig, AIFormat, ChatMessage, PendingReply } from "../lib/ai";

export function useMindMapAI(
  getMindMap: () => MindMap | null,
  getDocId: () => string,
) {
  // 历史消息保留在内存，不随单次对话丢失
  const messages = ref<ChatMessage[]>([]);
  // 进行中的回复：流式思考与回答文本实时更新，完成后并入 messages。
  // content 为 SSE 累积的回答原文，经 comark 流式渲染；编辑类指令输出的是
  // 操作 JSON（isOpsStream 命中），不实时渲染，等控制器解析后以反馈链展示
  const pending = ref<PendingReply | null>(null);
  const busy = ref(false);
  const sidebarOpen = ref(true);
  const settingsOpen = ref(false);
  const prompt = ref("");
  const config = ref<AIConfig>(loadAIConfig());
  // 三项齐全才可调用
  const ready = computed(
    () => !!(config.value.baseURL && config.value.apiKey && config.value.model),
  );

  // 配置变更后自动落盘到 localStorage（不入代码仓库），组件内不直接触达存储
  watch(config, (value) => {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(value));
    }
  }, { deep: true });

  // 当前请求的中止控制器：停止按钮 abort 它以取消进行中的生成（fetch 与流式读取一并中断）
  let abort: AbortController | null = null;
  let seq = 0;

  // AI 调用入口：优先走工具循环（观察-行动多轮迭代），服务端不支持 tools 参数
  // （HTTP 400/404）时退回单轮直出
  const generate = async (
    prompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
  ): Promise<AgentResult> => {
    const { baseURL, apiKey, model, format } = config.value;
    if (!baseURL || !apiKey || !model) throw new Error("请先点击右上角齿轮配置 AI 服务");
    try {
      return await runAgentLoop({ baseURL, apiKey, model, format }, prompt, history);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      if (e instanceof AIHttpError && (e.status === 400 || e.status === 404)) {
        // 退回单轮：结果按 ops JSON 解析（send 的兼容路径）
        const text = format === "anthropic"
          ? await anthropicGenerate({ baseURL, apiKey, model }, prompt, history)
          : await openaiGenerate({ baseURL, apiKey, model }, prompt, history);
        return { text, steps: [], answers: [], trail: [], reasoning: "" };
      }
      throw e;
    }
  };

  // ---- 工具循环（agentic loop）----
  // 模型可反复调用 mindmap_apply / mindmap_get_data（观察结果 → 决定下一步），
  // 直到给出最终回答或达到轮数上限；执行错误以 tool_result 返回，模型可自行修正重试

  const MAX_TOOL_ROUNDS = 8;

  // 携带 HTTP 状态的请求错误：工具循环据此识别"服务端不支持 tools"并退回单轮
  class AIHttpError extends Error {
    constructor(
      public status: number,
      body: string,
    ) {
      super(`AI 服务请求失败（HTTP ${status}）${body ? `：${body.slice(0, 160)}` : ""}`);
    }
  }

  // 面向模型的工具清单（OpenAI parameters 与 Anthropic input_schema 同形状）
  const AI_TOOLS = [
    {
      name: "mindmap_apply",
      description:
        "对思维导图执行一批结构化操作并返回逐步反馈。可用 op：" +
        "add(插入子树)/edit(改文本)/move(移动)/delete(删除)/render(整树替换)/" +
        "style(节点样式补丁)/collapse(折叠展开)/layout(布局方向 left|right|down|both)/" +
        "edge(连线样式 bezier|path|rPath)/undo/redo/answer(文本回答)/" +
        "selection(只读：当前选中节点)/history(只读：历史操作记录)。" +
        "target 支持 id/文本/路径 A/B/C/文本[n]；编辑类 op 不能与 undo/redo 混批。",
      input_schema: {
        type: "object",
        properties: {
          ops: {
            type: "array",
            description: "操作数组，每项含 op 字段（结构同提示词清单）",
            items: { type: "object" },
          },
        },
        required: ["ops"],
      },
    },
    {
      name: "mindmap_get_data",
      description:
        "读取当前思维导图完整数据（节点 id/文本/样式/折叠态）。执行操作前建议先读取以获得准确节点 id",
      input_schema: { type: "object", properties: {} },
    },
  ];

  // 单轮响应的归一结果：text 为模型文本；toolCalls 为请求执行的工具
  interface AgentRound {
    text: string;
    reasoning: string;
    toolCalls: Array<{ id: string; name: string; args: string }>;
    rawAssistant: unknown;
  }

  interface AgentResult {
    text: string;
    steps: AIEditStep[];
    answers: string[];
    trail: string[];
    reasoning: string;
  }

  // OpenAI 单轮（非流式）：tool_calls 由服务端整段返回，无需流式拼装
  async function openaiRound(
    cfg: { baseURL: string; apiKey: string; model: string },
    messages: unknown[],
    signal: AbortSignal,
  ): Promise<AgentRound> {
    const res = await fetch(cfg.baseURL.replace(/\/+$/, "") + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      signal,
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: 0.3,
        tools: AI_TOOLS.map((t) => ({
          type: "function",
          function: { name: t.name, description: t.description, parameters: t.input_schema },
        })),
        tool_choice: "auto",
      }),
    });
    if (!res.ok) throw new AIHttpError(res.status, await res.text().catch(() => ""));
    const msg = (await res.json())?.choices?.[0]?.message;
    return {
      text: typeof msg?.content === "string" ? msg.content : "",
      reasoning: msg?.reasoning_content ?? msg?.reasoning ?? "",
      toolCalls: (Array.isArray(msg?.tool_calls) ? msg.tool_calls : [])
        .map((t: { id?: string; function?: { name?: string; arguments?: string } }) => ({
          id: t.id ?? "",
          name: t.function?.name ?? "",
          args: t.function?.arguments ?? "{}",
        }))
        .filter((t: { id: string; name: string }) => t.id && t.name),
      rawAssistant: msg,
    };
  }

  // Anthropic 单轮（非流式）：tool_use 块整段返回
  async function anthropicRound(
    cfg: { baseURL: string; apiKey: string; model: string },
    messages: unknown[],
    signal: AbortSignal,
  ): Promise<AgentRound> {
    const res = await fetch(cfg.baseURL.replace(/\/+$/, "") + "/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      signal,
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: 8192,
        temperature: 0.3,
        tools: AI_TOOLS,
        messages,
      }),
    });
    if (!res.ok) throw new AIHttpError(res.status, await res.text().catch(() => ""));
    const json = await res.json();
    const blocks: Array<{ type: string; text?: string; thinking?: string; id?: string; name?: string; input?: unknown }> =
      json?.content ?? [];
    return {
      text: blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join(""),
      reasoning: blocks.filter((b) => b.type === "thinking").map((b) => b.thinking ?? "").join(""),
      toolCalls: blocks
        .filter((b) => b.type === "tool_use" && b.id && b.name)
        .map((b) => ({ id: b.id!, name: b.name!, args: JSON.stringify(b.input ?? {}) })),
      rawAssistant: { role: "assistant", content: blocks },
    };
  }

  // 工具循环驱动：每轮请求 → 有 tool_calls 就执行并把结果喂回，无则视为最终回答。
  // 进度（已执行工具与结果摘要）实时写入 pending.content；执行错误不中断循环，
  // 以 tool_result 形式交还模型自行修正
  async function runAgentLoop(
    cfg: { baseURL: string; apiKey: string; model: string; format: AIFormat },
    prompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
  ): Promise<AgentResult> {
    const ac = new AbortController();
    abort = ac;
    if (pending.value) {
      pending.value.reasoning = "";
      pending.value.content = "";
    }
    const docIdAtStart = getDocId();
    const steps: AIEditStep[] = [];
    const answers: string[] = [];
    const trail: string[] = [];
    let reasoning = "";
    // 工具执行器：apply 走控制器（含校验与整体事务），get_data 返回导图全量数据
    const execTool = async (name: string, args: string): Promise<string> => {
      try {
        if (getDocId() !== docIdAtStart) return JSON.stringify({ error: "文档已切换，操作中止" });
        const mindmap = getMindMap();
        if (!mindmap) return JSON.stringify({ error: "导图未初始化" });
        if (name === "mindmap_get_data") return JSON.stringify(mindmap.toJSON());
        if (name === "mindmap_apply") {
          const parsed: unknown = JSON.parse(args || "{}");
          const ops = (parsed as { ops?: unknown })?.ops;
          if (!Array.isArray(ops)) return JSON.stringify({ error: "缺少 ops 数组" });
          const r = await mindmap.ai.apply(ops as AIMindMapOp[]);
          steps.push(...r.steps);
          if (r.answer) answers.push(r.answer);
          return JSON.stringify({ applied: r.applied, steps: r.steps, ...(r.answer ? { answer: r.answer } : {}) });
        }
        return JSON.stringify({ error: `未知工具 ${name}` });
      } catch (e) {
        return JSON.stringify({ error: e instanceof Error ? e.message : String(e) });
      }
    };
    // 工具结果摘要（进度行展示用）：applied 计数或错误信息
    const summarize = (result: string, opCount: number): string => {
      try {
        const o = JSON.parse(result) as { error?: string; applied?: number };
        if (o.error) return `失败：${o.error}`;
        if (typeof o.applied === "number") return `已应用 ${o.applied}/${opCount} 项`;
        return "完成";
      } catch {
        return "完成";
      }
    };
    const round = async (messages: unknown[]) =>
      cfg.format === "anthropic"
        ? anthropicRound(cfg, messages, ac.signal)
        : openaiRound(cfg, messages, ac.signal);
    const base = history.map((h) => ({ role: h.role, content: h.content }));
    if (cfg.format === "anthropic") {
      const messages: unknown[] = [...base, { role: "user", content: prompt }];
      for (let i = 0; i < MAX_TOOL_ROUNDS; i++) {
        const out = await round(messages);
        if (out.reasoning) {
          reasoning += out.reasoning;
          if (pending.value) pending.value.reasoning = reasoning;
        }
        if (!out.toolCalls.length) return { text: out.text, steps, answers, trail, reasoning };
        messages.push(out.rawAssistant);
        for (const call of out.toolCalls) {
          const result = await execTool(call.name, call.args);
          const opCount = (() => { try { return ((JSON.parse(call.args) as { ops?: unknown[] }).ops ?? []).length; } catch { return 0; } })();
          trail.push(`· 第 ${i + 1} 轮 ${call.name}：${summarize(result, opCount)}`);
          if (pending.value) pending.value.content = trail.join("\n");
          messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: call.id, content: result }] });
        }
      }
      throw new Error(`AI 工具循环超出 ${MAX_TOOL_ROUNDS} 轮上限，已停止`);
    }
    const messages: unknown[] = [...base, { role: "user", content: prompt }];
    for (let i = 0; i < MAX_TOOL_ROUNDS; i++) {
      const out = await round(messages);
      if (out.reasoning) {
        reasoning += out.reasoning;
        if (pending.value) pending.value.reasoning = reasoning;
      }
      if (!out.toolCalls.length) return { text: out.text, steps, answers, trail, reasoning };
      messages.push(out.rawAssistant);
      for (const call of out.toolCalls) {
        const result = await execTool(call.name, call.args);
        const opCount = (() => { try { return ((JSON.parse(call.args) as { ops?: unknown[] }).ops ?? []).length; } catch { return 0; } })();
        trail.push(`· 第 ${i + 1} 轮 ${call.name}：${summarize(result, opCount)}`);
        if (pending.value) pending.value.content = trail.join("\n");
        messages.push({ role: "tool", tool_call_id: call.id, content: result });
      }
    }
    throw new Error(`AI 工具循环超出 ${MAX_TOOL_ROUNDS} 轮上限，已停止`);
  }

  // OpenAI Chat Completions 兼容格式（默认）：请求 baseURL + /chat/completions（流式）。
  // 思考过程：delta 上的 reasoning_content / reasoning 字段（DeepSeek-R1、通义、
  // Kimi 等推理模型）逐段收集到进行中消息实时展示；非流式响应退回一次性读取
  async function openaiGenerate(
    cfg: { baseURL: string; apiKey: string; model: string },
    prompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
  ): Promise<string> {
    if (pending.value) {
      pending.value.reasoning = "";
      pending.value.content = "";
    }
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
        messages: [...history, { role: "user", content: prompt }],
        temperature: 0.3,
        stream: true,
      }),
    });
    if (!res.ok) {
      throw new AIHttpError(res.status, await res.text().catch(() => ""));
    }
    // 服务端不支持流式：一次性读取，思考过程取完整 message 字段
    if (!res.body) {
      const data = await res.json();
      const msg = data?.choices?.[0]?.message;
      if (pending.value)
        pending.value.reasoning = msg?.reasoning_content ?? msg?.reasoning ?? "";
      if (!msg?.content) throw new Error("AI 服务返回内容为空");
      return msg.content;
    }
    // SSE 流式解析：逐 delta 分离思考（reasoning）与答案（content）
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
          const delta = JSON.parse(payload)?.choices?.[0]?.delta;
          if (!delta) continue;
          const think = delta.reasoning_content ?? delta.reasoning;
          if (typeof think === "string" && think && pending.value)
            pending.value.reasoning += think;
          if (typeof delta.content === "string" && delta.content) {
            content += delta.content;
            // 流式回答实时并入进行中消息，由 comark 流式渲染
            if (pending.value) pending.value.content = content;
          }
        } catch {
          // 忽略无法解析的行（心跳/注释等）
        }
      }
    }
    if (!content) throw new Error("AI 服务返回内容为空");
    return content;
  }

  // Anthropic Messages 原生格式：baseURL 需含 /v1（如 https://api.anthropic.com/v1），
  // 端点为 baseURL + /messages；鉴权用 x-api-key + anthropic-version 头。
  // 浏览器直连官方 API 必须显式声明 anthropic-dangerous-direct-browser-access 才允许
  // CORS。扩展思考（thinking）要求固定 temperature=1 且按模型逐个开启，此处不默认
  // 发送——Anthropic 模式下思考过程为空，仅答案文本流式展示
  async function anthropicGenerate(
    cfg: { baseURL: string; apiKey: string; model: string },
    prompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
  ): Promise<string> {
    if (pending.value) {
      pending.value.reasoning = "";
      pending.value.content = "";
    }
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
        messages: [...history, { role: "user", content: prompt }],
        stream: true,
      }),
    });
    if (!res.ok) {
      throw new AIHttpError(res.status, await res.text().catch(() => ""));
    }
    // 非流式兜底：content 数组按块类型分离思考与答案
    if (!res.body) {
      const json = await res.json();
      const blocks: Array<{ type: string; text?: string; thinking?: string }> =
        json?.content ?? [];
      if (pending.value) {
        pending.value.reasoning = blocks
          .filter((b) => b.type === "thinking")
          .map((b) => b.thinking ?? "")
          .join("");
      }
      const content = blocks
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("");
      if (!content) throw new Error("AI 服务返回内容为空");
      if (pending.value) pending.value.content = content;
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
          if (delta.type === "thinking_delta" && delta.thinking && pending.value) {
            pending.value.reasoning += delta.thinking;
          } else if (delta.type === "text_delta" && delta.text) {
            content += delta.text;
            if (pending.value) pending.value.content = content;
          }
        } catch {
          // 忽略无法解析的行（ping/心跳等）
        }
      }
    }
    if (!content) throw new Error("AI 服务返回内容为空");
    return content;
  }

  // 发送消息：编辑类指令产出一个原子变更（可整体撤销），提问类返回回答；
  // 全部对话（指令/回答/反馈/思考）保留在消息流中
  async function send() {
    const mindmap = getMindMap();
    if (!mindmap || busy.value) return;
    const text = prompt.value.trim();
    if (!text) return;
    // 未配置 AI 服务：直接展开设置面板
    if (!ready.value) {
      sidebarOpen.value = true;
      settingsOpen.value = true;
      return;
    }
    messages.value.push({ id: ++seq, role: "user", text });
    prompt.value = "";
    const replyId = ++seq;
    const sentDocId = getDocId();
    busy.value = true;
    pending.value = { reasoning: "", content: "" };
    try {
      // 历史上下文：只回传 user 指令与 assistant 文本回答；error 消息与操作
      // JSON（编辑类输出的 ops，已由控制器应用）不进入对话流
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
      const result = await generate(
        `用户需求：${text}\n当前导图：${JSON.stringify(mindmap.toJSON())}\n` +
          '仅输出 execute 的结构化参数 {"ops":[...]}，不输出 markdown，ops 内每项只允许以下字段：\n' +
          '- {"op":"add","target":"节点id或文本或路径","nodes":[{"text":"文本","children":[...]}],"index":可选}\n' +
          '- {"op":"edit","target":"...","text":"新文本"}\n' +
          '- {"op":"move","target":"...","parent":"可选新父","index":可选}\n' +
          '- {"op":"delete","target":"..."}\n' +
          '- {"op":"render","tree":{"text":"根文本","children":[...]}}（重排/重构时整树替换）\n' +
          '- {"op":"style","target":"...","style":{"backgroundColor":"#fef3c7","fontSize":18}}（修改节点外观，属性可选 color/backgroundColor/fontSize/fontWeight/fontFamily/radius/borderColor/borderWidth/lineHeight/padding，只需给出要改的属性）\n' +
          '- {"op":"collapse","target":"...","collapsed":true}（折叠/展开节点）\n' +
          '- {"op":"layout","direction":"left|right|down|both"}（布局方向）\n' +
          '- {"op":"edge","shape":"bezier|path|rPath"}（连线样式）\n' +
          '- {"op":"selection"}（只读：返回当前选中节点，供你了解用户选中了什么）\n' +
          '- {"op":"history"}（只读：返回历史操作记录）\n' +
          '- {"op":"answer","text":"回答内容"}（无需修改导图的提问或问候）\n' +
          'target 支持节点 id、节点文本、路径 "A/B/C"；编辑类（add/edit/move/delete/render/style/collapse/layout/edge）不能与 undo/redo 混用；不要添加以上列出的字段之外的任何字段。',
        history,
      );
      if (getDocId() !== sentDocId) return;
      // 工具循环已执行操作：执行轨迹 + 反馈链直接入对话流（操作经由工具完成，
      // 无需再解析文本 ops）
      if (result.steps.length) {
        const texts = [
          result.trail.length ? result.trail.join("\n") : "",
          ...result.answers,
          result.text && !isOpsStream(result.text) ? result.text : "",
        ].filter(Boolean);
        messages.value.push({
          id: replyId,
          role: "assistant",
          text: texts.join("\n\n") || "（已完成操作）",
          steps: result.steps,
          reasoning: result.reasoning || undefined,
        });
        return;
      }
      let raw: unknown;
      // 单轮退回路径的自愈循环：解析失败 / apply 校验或执行报错时，把错误回传给
      // 模型再修一轮（工具循环模式本身已通过 tool_result 自愈，无需处理），最多
      // MAX_REPAIR_ROUNDS 轮；轮次进度实时写进进行中消息
      const MAX_REPAIR_ROUNDS = 3;
      const convo = [...history];
      let last = result.text;
      let ops: unknown[] | null = null;
      for (let round = 0; ; round++) {
        try {
          raw = JSON.parse(last);
        } catch {
          raw = undefined;
        }
        const candidate = (raw as { ops?: unknown } | undefined)?.ops;
        ops = Array.isArray(candidate) ? candidate : null;
        if (Array.isArray(ops)) {
          if (!ops.length) {
            messages.value.push({ id: replyId, role: "assistant", text: "（无需修改导图）" });
            return;
          }
          try {
            const r = await mindmap.ai.apply(ops as AIMindMapOp[]);
            // 等待期间切换/新建了导图：旧文档的回复不落入新对话流
            if (getDocId() !== sentDocId) return;
            messages.value.push({
              id: replyId,
              role: "assistant",
              text: r.answer ?? (r.applied ? "" : "（未产生任何操作）"),
              steps: r.steps.length ? r.steps : undefined,
              reasoning: pending.value?.reasoning || undefined,
            });
            return;
          } catch (e) {
            if (round >= MAX_REPAIR_ROUNDS || getDocId() !== sentDocId) throw e;
            const msg = e instanceof Error ? e.message : String(e);
            if (pending.value) pending.value.content = `第 ${round + 1} 轮修正：${msg}`;
            convo.push({ role: "assistant", content: last });
            const retryPrompt =
              `上一次输出的操作执行失败：${msg}。请修正 ops 后重新输出完整的 {"ops":[...]}，只输出 JSON。`;
            const { baseURL, apiKey, model, format } = config.value;
            last = format === "anthropic"
              ? await anthropicGenerate({ baseURL, apiKey, model }, retryPrompt, convo)
              : await openaiGenerate({ baseURL, apiKey, model }, retryPrompt, convo);
            continue;
          }
        }
        // 解析失败：同样回传自愈，超出轮数上限才报错给用户
        if (round >= MAX_REPAIR_ROUNDS || getDocId() !== sentDocId) {
          messages.value.push({ id: replyId, role: "error", text: "演示助手需要结构化 JSON 操作" });
          return;
        }
        if (pending.value) pending.value.content = `第 ${round + 1} 轮修正：输出格式`;
        convo.push({ role: "assistant", content: last });
        const { baseURL, apiKey, model, format } = config.value;
        last = format === "anthropic"
          ? await anthropicGenerate(
              { baseURL, apiKey, model },
              '你的输出无法解析为 JSON。请重新输出完整的 {"ops":[...]}，只输出 JSON，不要 markdown 或说明文字。',
              convo,
            )
          : await openaiGenerate(
              { baseURL, apiKey, model },
              '你的输出无法解析为 JSON。请重新输出完整的 {"ops":[...]}，只输出 JSON，不要 markdown 或说明文字。',
              convo,
            );
      }
    } catch (e) {
      if (getDocId() !== sentDocId) return;
      // 用户主动停止：不算错误，保留已流式产生的部分回答（无内容则给提示）
      if (e instanceof DOMException && e.name === "AbortError") {
        const partial = pending.value?.content ?? "";
        messages.value.push({
          id: replyId,
          role: "assistant",
          text: partial && !isOpsStream(partial) ? partial : "（已停止生成）",
          reasoning: pending.value?.reasoning || undefined,
        });
        return;
      }
      messages.value.push({
        id: replyId,
        role: "error",
        text: e instanceof Error ? e.message : String(e),
      });
    } finally {
      busy.value = false;
      pending.value = null;
      abort = null;
    }
  }

  // 停止正在进行的 AI 生成：中断请求与流式读取，回到可继续输入状态
  function stop() {
    abort?.abort();
  }

  // 清空 AI 对话流：新建/切换导图时调用，避免旧文档的指令与回答污染新文档的对话
  function clear() {
    messages.value = [];
    pending.value = null;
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
  };
}
