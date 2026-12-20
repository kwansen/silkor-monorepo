import { capabilityKey } from "@silkor/core";
import type { AIFlowGraph } from "./ai-protocol.js";
import type { FlowData } from "./data.js";
import type { FlowLayoutOptions } from "./auto-layout.js";

// 自动布局能力：契约由 flowchart（Domain Core）定义，官方实现是纯函数
// layoutFlowGraph，第三方可按同名能力键注册覆盖（例如接入 ELK/dagre 的绕障
// 布局），与 mindmap.auto-layout 同构。单独成文件让布局器保持零运行时依赖。
//
// 返回值允许 Promise：ELK 等外部引擎是异步的，消费方一律 await（同步实现
// 被 await 同样立即返回），第三方既可实现同步纯函数也可实现异步引擎。
export interface FlowAutoLayoutCapability {
  layout(graph: AIFlowGraph, options: FlowLayoutOptions): FlowData | Promise<FlowData>;
}

export const FLOW_AUTO_LAYOUT_CAPABILITY =
  capabilityKey<FlowAutoLayoutCapability>("flowchart.auto-layout");
