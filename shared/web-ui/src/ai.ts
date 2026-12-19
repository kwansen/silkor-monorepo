// AI 侧边栏共享的数据模型与小工具（纯 TS，无 DOM 事件绑定）。
// 领域差异（steps 类型、localStorage key）由各 app 的 lib/ai.ts 适配层注入。

export type AIFormat = "openai" | "anthropic";

export interface AIConfig {
  baseURL: string;
  apiKey: string;
  model: string;
  format: AIFormat;
}

export interface ChatMessage<Step = never> {
  id: number;
  // user = 用户指令；assistant = AI 回复（回答/反馈）；error = 失败信息
  role: "user" | "assistant" | "error";
  text: string;
  steps?: Step[];
  reasoning?: string;
}

export interface PendingReply {
  reasoning: string;
  content: string;
}

export function loadAIConfig(storageKey: string): AIConfig {
  const empty: AIConfig = { baseURL: "", apiKey: "", model: "", format: "openai" };
  if (typeof localStorage === "undefined") return empty;
  try {
    return {
      ...empty,
      ...JSON.parse(localStorage.getItem(storageKey) ?? "{}"),
    };
  } catch {
    return empty;
  }
}

// 操作 JSON 形态的输出不实时渲染，等控制器解析完成后以反馈链展示；
// 纯文本回答才走 Markdown 流式渲染。
export function isOpsStream(text: string): boolean {
  const s = text.trimStart();
  return s.startsWith("{") || s.startsWith("[") || s.startsWith("```");
}
