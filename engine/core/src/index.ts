// 核心库入口
export { App } from './App.js'
export { Node, type NodeOptions, type Bounds, type NodeChangeEvent } from './Node.js'
export type { Plugin } from './Plugin.js'
export { capabilityKey, type CapabilityKey, type CapabilityMeta } from './Capability.js'
export { CapabilityRegistry } from './CapabilityRegistry.js'
export { Camera, type CameraState } from './Camera.js'
export { Renderer } from './Renderer.js'
export { EdgePan } from './EdgePan.js'
export { ShapeNode, type ShapeNodeOptions } from './nodes/ShapeNode.js'
export { Rect, type RectOptions } from './nodes/Rect.js'
export { Ellipse, type EllipseOptions } from './nodes/Ellipse.js'
export { Circle, type CircleOptions } from './nodes/Circle.js'
export { Triangle, type TriangleOptions } from './nodes/Triangle.js'
export { Parallelogram, type ParallelogramOptions } from './nodes/Parallelogram.js'
export { Text } from './nodes/Text.js'
export { Edge, pointsBounds } from './nodes/Edge.js'
export type { EdgeOptions, EdgePoint, EdgeShape, PathSegment } from './nodes/Edge.js'

// 能力契约（接口 + capabilityKey）统一由 core 定义与命名，实现可被替换——
// 插件包只留实现，消费方（领域包/第三方）只依赖契约，不依赖实现包
export type { ViewportCapability } from './capabilities/viewport.js'
export { VIEWPORT_CAPABILITY } from './capabilities/viewport.js'
export type { CommandDefinition, CommandCapability } from './capabilities/command.js'
export { COMMAND_CAPABILITY } from './capabilities/command.js'
export type {
  HistoryCommand,
  HistoryCapability,
  SerializedCommand,
  HistorySnapshot,
} from './capabilities/history.js'
export { HISTORY_CAPABILITY, CompositeCommand, compose } from './capabilities/history.js'
export type { MarqueeRect, SelectionChange, SelectionCapability } from './capabilities/selection.js'
export { selectionCapabilityKey } from './capabilities/selection.js'
export type { EditableText, TextEditorCapability } from './capabilities/text-editor.js'
export { TEXT_EDITOR_CAPABILITY } from './capabilities/text-editor.js'
export type { ExportOptions, ExporterCapability } from './capabilities/exporter.js'
export { EXPORT_CAPABILITY } from './capabilities/exporter.js'
export type { Point, PointerHandlers, PointerCapability } from './capabilities/interaction.js'
export type { CanvasClickCapability } from './capabilities/interaction.js'
export { POINTER_CAPABILITY, CANVAS_CLICK_CAPABILITY } from './capabilities/interaction.js'
export type {
  ClipboardEntry,
  ClipboardConsumer,
  ClipboardCapability,
  ClipboardEventContext,
  CopyDecision,
  PasteTextDecision,
} from './capabilities/clipboard.js'
export {
  CLIPBOARD_CAPABILITY,
  SILKOR_CLIPBOARD_MIME,
  hasTextSelection,
  hasDocumentTextSelection,
} from './capabilities/clipboard.js'