// 流程图包入口：默认开箱即用——new FlowChart({ canvas, data }) 由场景自建 App
// 并装配官方插件预设；需要替换官方实现或共用宿主时经 FlowChartOptions.app 显式装配。
export { FlowChart } from './flowchart.js'
export type { FlowChartOptions } from './flowchart.js'
// Plugin 随 FlowChartOptions.plugins 进入公共 API（第三方形状插件实现该接口）
export type { Plugin } from '@silkor/core'
export { Shape } from './Shape.js'
export type { ShapeStyle, ShapeOptions } from './Shape.js'
export {
  RectShape,
  Diamond,
  EllipseShape,
  Parallelogram,
  Hexagon,
  Database,
} from './shapes.js'
export { FlowEdge } from './FlowEdge.js'
export type { PortDir, FlowEdgeHints } from './FlowEdge.js'
// 形状注册表：契约 + 官方形状插件（内置六形状），第三方形状按能力键扩展
export { BuiltinShapes, SHAPE_REGISTRY_CAPABILITY } from './shape-registry.js'
export type { ShapeRegistryCapability, ShapeDescriptor } from './shape-registry.js'
// 吸附能力：契约 + 官方吸附插件（对齐/等间距吸附），第三方吸附策略按能力键同名覆盖
export { BuiltinSnap, SNAP_CAPABILITY } from './snap-capability.js'
export type { SnapCapability, SnapInput } from './snap-capability.js'
export type {
  Bounds,
  SnapGuides,
  SpacingGuide,
  SnapOptions,
  SnapResult,
} from './snap.js'
// 边路由能力：契约 + 官方路由插件（正交折线 + 圆角 + 箭头），第三方路由策略按能力键同名覆盖
export { BuiltinEdgeRouter, EDGE_ROUTER_CAPABILITY } from './edge-router.js'
export type {
  EdgeRouterCapability,
  EdgeRouteInput,
  EdgeRenderStyle,
} from './edge-router.js'
export type {
  ShapeKind,
  BuiltinShapeKind,
  FlowNodeData,
  FlowEdgeData,
  FlowData,
  FlowChangeType,
} from './data.js'
// AI 结构化操作协议、语义图规整与确定性 DAG 自动布局
export {
  normalizeAIFlowGraph,
  normalizeAIFlowOps,
  inferFlowShape,
  toSemanticGraph,
} from './ai-protocol.js'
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
} from './ai-protocol.js'
export { layoutFlowGraph } from './auto-layout.js'
export type { FlowLayoutDirection, FlowLayoutOptions } from './auto-layout.js'
export { FLOW_AUTO_LAYOUT_CAPABILITY } from './flow-layout-capability.js'
export type { FlowAutoLayoutCapability } from './flow-layout-capability.js'
// ELK 布局能力：官方默认布局器（异步），第三方按同名能力键覆盖
export { ElkAutoLayout, layoutFlowGraphWithELK } from './elk-auto-layout.js'
