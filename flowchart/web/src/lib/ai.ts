// AI 侧边栏数据模型与小工具：通用部分在 @silkor/web-ui/ai，
// 这里只注入 flowchart 的 steps 领域类型与 localStorage key。
import type { AIFlowStep } from "@silkio/flowchart";
import type { AIConfig, ChatMessage as SharedChatMessage } from "@silkor/web-ui/ai";
import { isOpsStream, loadAIConfig as loadConfigByKey } from "@silkor/web-ui/ai";

export type { AIConfig, AIFormat, PendingReply } from "@silkor/web-ui/ai";
export { isOpsStream };

export type ChatMessage = SharedChatMessage<AIFlowStep>;

export const AI_CONFIG_KEY = "flowchart-ai-config";

export function loadAIConfig(): AIConfig {
  return loadConfigByKey(AI_CONFIG_KEY);
}
