# @silkor/plugin-interaction

指针交互机制层，导出两个插件：

- `Pointer`：统一绑定画布/窗口/文档的指针与键盘事件，负责事件撤销与坐标换算，回调直接拿世界坐标。
- `Clicker`：画布点击分发，拖拽阈值判定、命中测试与节点点击/空白点击回调。

两者独立绑定事件，不互相依赖；点击判定与命中分发属于机制层，core 只保留渲染与能力机制。

## 安装

```sh
pnpm add @silkor/plugin-interaction
```

peer 依赖 `@silkor/core`。契约（`PointerHandlers` / `PointerCapability` / `POINTER_CAPABILITY` / `CanvasClickCapability` / `CANVAS_CLICK_CAPABILITY`）由 core 定义。

## 用法

```ts
import { POINTER_CAPABILITY, CANVAS_CLICK_CAPABILITY } from '@silkor/core'
import { Pointer, Clicker } from '@silkor/plugin-interaction'

app.use(new Pointer())
app.use(new Clicker())

const unbind = app.require(POINTER_CAPABILITY).bind(canvas, {
  onDown: (e, world) => { /* world 已是世界坐标 */ },
  onWindowMove: (e, world) => { /* 拖拽跟踪 */ },
  onKeydown: (e) => { /* 编辑态守卫由消费方做 */ },
})

const clicks = app.require(CANVAS_CLICK_CAPABILITY)
clicks.onNodeClick(node, (n) => { /* 激活节点 */ })
clicks.onBlankClick(() => { /* 清空选中 */ })
```

## API

`PointerCapability.bind(canvas, handlers): () => void` 支持的回调：

| 回调 | 触发时机 |
| --- | --- |
| `onDown(e, world)` | 画布 mousedown（任意按键，按键过滤由消费方决定） |
| `onCanvasMove(e, world)` | 画布 mousemove（悬浮类交互） |
| `onCanvasLeave()` | 画布 mouseleave |
| `onWindowMove(e, world)` | window mousemove（拖拽/框选等全局跟踪） |
| `onWindowUp(e, world)` | window mouseup |
| `onKeydown(e)` | document keydown |

返回的撤销函数幂等；`dispose()` 会统一撤销未单独撤销的绑定。

`CanvasClickCapability`：

| 方法 | 说明 |
| --- | --- |
| `onBlankClick(handler \| null)` | 覆盖语义；未命中任何节点时触发，传 null 取消 |
| `onNodeClick(node, handler \| null)` | 覆盖语义；该节点被点击命中时触发，传 null 取消 |

`Clicker.DRAG_THRESHOLD = 3`（屏幕像素）：位移超过阈值视为拖拽，既不激活节点也不触发空白点击。拖拽阈值与框选成框阈值各自独立，互不替代。

## 开发

```sh
pnpm --filter @silkor/plugin-interaction build
```
