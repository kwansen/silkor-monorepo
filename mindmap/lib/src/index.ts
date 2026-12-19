// 统一导出 MindMap 与相关类型
export { MindMap } from "./mindmap"
// 包内不变量断言开关：生产环境可关闭（默认开启，违例即抛错）
export { setInvariantsEnabled } from "./invariants"
export type {
  Style,
  MindMapNode,
  MindMapOptions,
  LayoutDirection,
  LayoutDirectionRef,
  MindMapChangeType,
} from "./types"
// 自动布局：契约 + 官方树形布局插件（第三方布局插件按能力键同名覆盖）
export { BuiltinTreeLayout } from "./layout"
export { AUTO_LAYOUT_CAPABILITY } from "./auto-layout"
export type { AutoLayoutCapability, AutoLayoutOptions } from "./auto-layout"
// AI 编辑：结构化 op 协议 + 控制器 + 插件（模型工具调用由宿主负责）
export {
  AIEditingController,
  AIEditingPlugin,
  AI_EDITING_CAPABILITY,
  normalizeAIOps,
  normalizeRenderTree,
  parseTargetSegment,
  resolveTargetByPath,
} from "./ai"
export type {
  AIMindMapOp,
  AIMindMapAddOp,
  AIMindMapEditOp,
  AIMindMapMoveOp,
  AIMindMapDeleteOp,
  AIMindMapRenderOp,
  AIMindMapAnswerOp,
  AIMindMapUndoOp,
  AIMindMapRedoOp,
  AIMindMapHistoryOp,
  AIEditResult,
  AIEditStep,
} from "./ai"
