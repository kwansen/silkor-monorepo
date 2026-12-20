# @silkor/plugin-viewport

画布平移与缩放：滚轮以鼠标为中心缩放，右键拖拽平移（左键保留给选择/拖节点），支持按内容包围盒拟合与居中。

## 安装

```sh
pnpm add @silkor/plugin-viewport
```

peer 依赖 `@silkor/core`。契约（`ViewportCapability` / `VIEWPORT_CAPABILITY`）由 core 定义，`fit` 入参即 core 的 `Bounds`。

## 用法

```ts
import { VIEWPORT_CAPABILITY } from '@silkor/core'
import { Viewport } from '@silkor/plugin-viewport'

app.use(new Viewport())          // install(app, canvas) 由 app.use 传入画布
const viewport = app.require(VIEWPORT_CAPABILITY)

viewport.fit(bounds)             // 缩放 + 居中，缩放限制 0.2~8 倍，padding 默认 40
viewport.center(bounds)          // 保持当前缩放，仅平移使包围盒中心对齐画布中心
viewport.beginPan(e)             // 从一次 mousedown 开启平移会话，移动/结束由插件接管
```

## API

| 方法 | 说明 |
| --- | --- |
| `beginPan(e: MouseEvent)` | 从指定指针事件开始平移，不限制按键，触发时机由交互方决定 |
| `fit(bounds, padding = 40)` | 按内容包围盒缩放并居中，缩放范围 0.2~8 |
| `center(bounds)` | 保持缩放不变，仅平移居中 |

`install` 绑定画布 `wheel` / `mousedown` / `contextmenu` 与 window 的 `mousemove` / `mouseup`；`dispose()` 撤销全部监听并复位状态，幂等。

## 开发

```sh
pnpm --filter @silkor/plugin-viewport build
```
