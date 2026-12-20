# @silkio/mindmap

思维导图领域库：基于 `@silkor/core` 与 `@silkor/preset`，提供开箱即用的 `MindMap` 门面、树形布局、可逆编辑、折叠、AI 结构化编辑与历史序列化。默认便捷模式下使用方只需依赖本包，不接触引擎内部。

## 安装

```sh
pnpm add @silkio/mindmap
```

依赖 `@silkor/core`、`@silkor/preset`（workspace 内为 `workspace:*`）。

## 快速开始

```ts
import { MindMap, type MindMapNode } from '@silkio/mindmap'

const data: MindMapNode = {
  text: '主题',
  children: [
    { text: '分支 A', children: [{ text: '细节', children: [] }] },
    { text: '分支 B', children: [] },
  ],
}

const mindmap = new MindMap({
  canvas,
  data,
  direction: 'right',
  onChange: (type) => save(mindmap.toJSON()),
})

await mindmap.selectRoot()   // 等待异步初始化完成并选中根节点
// 页面卸载时：mindmap.destroy()
```

构造期 `init`（建树/布局/挂载）是异步流程：失败经 `onError` 回调通知（缺省仅 `console.error`）；`selectRoot()` 内部等待就绪，是宿主等待初始化完成的便捷入口。

## 装配模式

| 模式 | 用法 | 说明 |
| --- | --- | --- |
| 便捷（默认） | 传 `canvas` | 场景自建 `App` 并安装 `@silkor/preset` 的全部官方插件 |
| 显式 | 传 `app` | 复用宿主自建并已装配官方插件的 `App`，场景只补齐自有插件；装配缺口由 `require` 报错 |

`canvas` 与 `app` 二选一，都不传会抛错。两种模式下官方实现都可按能力契约替换。

## 主要选项

`MindMapOptions`：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `direction` | `'left'` | `'left'` / `'right'` / `'down'`（组织结构）/ `'both'`（双向平衡） |
| `levelStyles` | `[]` | 按级数的样式配置，索引 0 为根节点；超出长度套用最后一项；节点 `style` 优先 |
| `levelGap` / `siblingGap` | `48` / `12` | 父子间距 / 兄弟间距（初布局与重布局共用） |
| `edgeStyle` | `'bezier'` | `'bezier'` / `'path'`（Z 折线）/ `'rPath'`（圆角折线） |
| `onChange` | — | 数据变化回调，当前数据用 `toJSON()` 导出 |
| `plugins` | `[]` | 额外插件，在官方布局插件之后、初始数据加载之前安装（可覆盖同名能力） |
| `onError` | — | 初始化失败出口 |

`MindMapNode`：`{ id?, text, style?, collapsed?, children }`。`toJSON()` 会捕获节点 `id`，用于历史与数据往返时保持节点同一性。

## 主要 API

| 方法 | 说明 |
| --- | --- |
| `toJSON()` | 导出当前数据树（含折叠态与节点自定义样式） |
| `selectRoot()` / `selectAll()` | 选中根节点（等待就绪）/ 全选 |
| `hasSelection` / `onSelectionChange(cb)` | 选中状态快照 / 订阅变化，注册时先回调一次当前值，返回退订函数 |
| `undo()` / `redo()` / `canUndo` / `canRedo` | 撤销重做（编辑中或拖拽中被守卫拦截时返回 false） |
| `setLayout(direction)` | 切换布局方向，根节点屏幕位置保持原地，记入历史 |
| `setEdgeStyle(shape)` | 切换连线样式，记入历史 |
| `collapseOthers()` / `expandAll()` | 折叠其他分支 / 展开全部 |
| `fit()` / `center()` | 适应视图 / 保持缩放居中 |
| `toImage(options?)` | 导出画布图片 `Blob` |
| `exportHistory()` / `importHistory(data)` | 历史栈快照，导入时按节点 id 重建命令 |
| `ai` | `AIEditingController`，见下节 |
| `destroy()` | 卸载插件、移除监听并清理场景 |

## AI 结构化编辑

宿主负责模型调用与上下文，本库只接受并校验结构化 op。一条操作即一个原子变更，执行结果含 `applied` 条数与逐步反馈 `steps`。

```ts
const result = await mindmap.ai.apply([
  { op: 'add', target: '主题', nodes: [{ text: '新分支', children: [] }] },
  { op: 'answer', text: '已添加分支' },
])
```

支持 `add` / `edit` / `move` / `delete` / `render`（整树替换）/ `style` / `collapse` / `layout` / `edge` / `selection` / `answer` / `undo` / `redo` / `history`。`target` 可为节点 id、文本、路径（`A/B/C`）或带序号文本（`文本[2]`）；缺省为当前激活锚点。改图与 undo/redo 不能混在同一批。

扩展点：`AUTO_LAYOUT_CAPABILITY` + `BuiltinTreeLayout`（第三方布局插件按同名能力键覆盖）、`AI_EDITING_CAPABILITY` + `AIEditingPlugin`。

## 开发

```sh
pnpm --filter @silkio/mindmap build
```

`tests/` 目录已有测试文件，但本包 `test` 脚本目前仍是 npm 默认占位（会报错），尚未接入测试运行器。
