# @silkio/flowchart

流程图领域库：基于 `@silkor/core` 与 `@silkor/preset`，提供开箱即用的 `FlowChart` 门面、形状与连线、正交边路由、吸附、ELK 自动布局、可逆编辑与 AI 结构化编辑。默认便捷模式下使用方只需依赖本包。

## 安装

```sh
pnpm add @silkio/flowchart
```

依赖 `@silkor/core`、`@silkor/preset` 与 `elkjs`。

## 快速开始

```ts
import { FlowChart, type FlowData } from '@silkio/flowchart'

const data: FlowData = {
  nodes: [
    { id: 'start', shape: 'ellipse', x: 60, y: 100, text: '开始' },
    { id: 'step', shape: 'rect', x: 300, y: 100, text: '处理' },
    { id: 'end', shape: 'ellipse', x: 540, y: 100, text: '结束' },
  ],
  edges: [
    { from: 'start', to: 'step', fromDir: 'right', toDir: 'left' },
    { from: 'step', to: 'end', fromDir: 'right', toDir: 'left' },
  ],
}

const chart = new FlowChart({
  canvas,
  data,
  onChange: (type) => save(chart.toJSON()),
})

// 页面卸载时：chart.destroy()
```

`FlowChartOptions`：

| 字段 | 说明 |
| --- | --- |
| `canvas` | 画布元素（便捷模式必传） |
| `data` | 初始图数据 |
| `app` | 可选；复用宿主自建并装配好官方插件的 `App`，场景只补齐自有能力 |
| `plugins` | 可选；额外插件，在官方形状/吸附/路由插件之后、初始数据加载之前安装 |
| `onChange` | 数据变化回调，当前数据用 `toJSON()` 导出 |

## 数据格式

`FlowData = { nodes: FlowNodeData[], edges: FlowEdgeData[] }`。

- `FlowNodeData`：`{ id?, shape, x, y, width?, height?, text, style? }`。`shape` 为开放字符串，内置 `rect` / `diamond` / `ellipse` / `parallelogram` / `hexagon` / `database`，第三方可按 kind 注册自定义形状。`style` 只存与默认样式的差异字段。
- `FlowEdgeData`：`{ from, to, fromDir?, toDir?, text? }`。端口方向缺省时按创建时的主导方向自动选边，`text` 为连线标签。

`FlowChangeType`：`add` / `delete` / `move` / `resize` / `connect` / `reconnect` / `text` / `replace` / `ai`。

## 主要 API

| 方法 | 说明 |
| --- | --- |
| `toJSON()` / `setData(data)` | 导出 / 整体替换图数据 |
| `addNode(input)` / `createNodeFrom(...)` | 新增节点、按方向快速创建 |
| `updateEdge(...)` / `removeNode(ref)` / `removeEdge(ref)` | 连线与节点编辑 |
| `replaceSelected(kind)` / `replaceShape(ref, kind)` | 替换形状 |
| `setNodeText(ref, text)` / `setNodeStyle(ref, patch)` | 文本与样式修改 |
| `selectAll()` / `copySelected()` / `paste()` / `pasteText(text)` / `deleteSelected()` | 选中与剪贴板操作 |
| `getSelectedNodeRefs()` / `getSelectedEdgeRefs()` / `hasShapeSelection` / `onSelectionChange(cb)` | 选中查询与订阅 |
| `undo()` / `redo()` / `canUndo` / `canRedo` / `clearHistory()` | 历史操作 |
| `exportHistory()` / `importHistory(data)` / `historyReport()` | 历史快照与可读报告 |
| `relayout(options?)` | 自动布局（默认 ELK 异步布局器） |
| `fit()` / `center()` / `setZoom(scale)` / `zoom` / `screenToWorld(x, y)` / `onViewportChange(cb)` | 视口控制 |
| `toImage(options?)` | 导出画布图片 `Blob` |
| `apply(rawOps, options?)` | AI 结构化操作，见下节 |
| `destroy()` | 卸载插件、移除监听并清理场景 |

## 扩展点

四个能力均可按同名能力键覆盖官方实现，通过 `plugins` 选项装配：

| 能力键 | 官方实现 | 作用 |
| --- | --- | --- |
| `SHAPE_REGISTRY_CAPABILITY` | `BuiltinShapes` | 按 kind 注册形状工厂；第三方注册自定义形状（示例见 `flowchart/web/src/lib/flowchart.ts` 的便签形状） |
| `SNAP_CAPABILITY` | `BuiltinSnap` | 拖拽时的对齐与等间距吸附 |
| `EDGE_ROUTER_CAPABILITY` | `BuiltinEdgeRouter` | 正交折线路由、圆角与箭头 |
| `FLOW_AUTO_LAYOUT_CAPABILITY` | `ElkAutoLayout` | 异步 DAG 自动布局（`layoutFlowGraphWithELK`）；另有同步的 `layoutFlowGraph` |

## AI 结构化编辑

宿主负责模型调用，本库只接受并校验结构化 op；批量操作合并为一条 `ai` 原子命令入栈。

```ts
const result = await chart.apply([
  { op: 'createNode', ref: 'start', dir: 'right', shape: 'rect', text: '新步骤' },
  { op: 'answer', text: '已添加步骤' },
])
```

支持 `render`（语义图整图替换）/ `createNode` / `updateEdge` / `replaceShape` / `setNodeText` / `removeNode` / `removeEdge` / `style` / `layout` / `selection` / `answer` / `undo` / `redo` / `history`。`normalizeAIFlowOps`、`toSemanticGraph`、`inferFlowShape` 等纯函数可用于规整模型输出。编辑中或画布交互进行中会抛错；改图与 undo/redo 不能混在同一批。

## 开发

```sh
pnpm --filter @silkio/flowchart build
pnpm --filter @silkio/flowchart test    # vitest run
```
