// 流程图 AI 结构化操作协议与布局辅助转发出口。
export {
  normalizeAIFlowGraph,
  normalizeAIFlowOps,
  inferFlowShape,
  toSemanticGraph,
} from "./ai-protocol.js";
export type {
  AIFlowRole,
  AIFlowNode,
  AIFlowEdge,
  AIFlowGraph,
  NormalizedFlowNode,
  NormalizedFlowGraph,
  AIFlowOp,
  AIFlowRenderOp,
  AIFlowCreateNodeOp,
  AIFlowUpdateEdgeOp,
  AIFlowStyleOp,
  AIFlowLayoutOp,
  AIFlowSelectionOp,
  AIFlowUndoOp,
  AIFlowRedoOp,
  AIFlowHistoryOp,
  AIFlowStep,
  AIFlowApplyOptions,
  AIFlowApplyResult,
} from "./ai-protocol.js";
export { layoutFlowGraph } from "./auto-layout.js";
export type { FlowLayoutDirection, FlowLayoutOptions } from "./auto-layout.js";
export { FLOW_AUTO_LAYOUT_CAPABILITY } from "./flow-layout-capability.js";
export type { FlowAutoLayoutCapability } from "./flow-layout-capability.js";
export { ElkAutoLayout, layoutFlowGraphWithELK } from "./elk-auto-layout.js";
