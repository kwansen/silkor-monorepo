# @silkor/plugin-selection

选中机制层：单选/多选模型 + 框选会话。负责选中集合的存取与变化通知、框选会话（按下 → 拖拽成框 → 松手）与橡皮筋渲染；选中/框选的业务语义（激活编辑、高亮样式、命中规则）由消费方建模。

## 安装

```sh
pnpm add @silkor/plugin-selection
```

peer 依赖 `@silkor/core`。契约（`SelectionCapability<T>` / `selectionCapabilityKey<T>()` / `SelectionChange` / `MarqueeRect`）由 core 定义，条目类型由消费方按场景标注。

## 用法

```ts
import { selectionCapabilityKey } from '@silkor/core'
import { Selection } from '@silkor/plugin-selection'

app.use(new Selection({ hitRect: (rect) => nodes.filter((n) => intersects(n, rect)) }))

const selection = app.require(selectionCapabilityKey<MyNode>())
selection.onChange = ({ added, removed, items }) => { /* 高亮等场景语义 */ }
selection.set([nodeA, nodeB])
```

框选由宿主在空白按下时调用 `beginMarquee(e)` 启动，插件接管后续 `mousemove` / `mouseup`，按 `hitRect` 命中条目并回调；框选本身不直接改选中模型，消费方在 `onMarqueeEnd` 里调用 `set`。

## API

| 成员 | 说明 |
| --- | --- |
| `items` | 当前选中集合（保持传入顺序） |
| `has(item)` / `set(items)` / `clear()` | 查询、整体替换、清空；成员一致或已为空时无操作，不触发回调 |
| `onChange` | `{ added, removed, items }`，由 `set` / `clear` 触发 |
| `hitRect` | 框选命中规则，公开可写；未赋值时框选无命中结果 |
| `beginMarquee(e)` | 开启框选，位移超过 3 屏幕像素才成框（区分点击与拖框） |
| `marqueeActive` | 会话进行中（含未成框的点击窗口期） |
| `onMarqueeStart` | 首帧成框时触发一次，适合清空既有选中态 |
| `onMarqueeMove` | 拖框中每帧触发，携带世界坐标选框与命中结果 |
| `onMarqueeEnd` | 松手触发，`rect` 为 null 表示未成框（普通点击） |

成框后指针贴近画布边缘会触发 core 的边缘自动平移；`dispose()` 撤销监听、移除选框节点并重置模型。

## 开发

```sh
pnpm --filter @silkor/plugin-selection build
```
