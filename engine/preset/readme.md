# @silkor/preset

一键装配全部官方能力插件；官方插件清单与装配顺序的单一事实来源。领域包（mindmap / flowchart）的默认便捷模式与显式装配的宿主共用同一套清单，新增官方插件只改这里。

## 安装

```sh
pnpm add @silkor/preset
```

本包依赖全部官方插件，peer 依赖 `@silkor/core`。

## 用法

```ts
import { App } from '@silkor/core'
import { officialPlugins } from '@silkor/preset'

const app = new App(canvas)
for (const plugin of officialPlugins()) app.use(plugin)
```

`officialPlugins(): Plugin[]` 每次调用返回新的实例数组。返回顺序即装配顺序：

| 顺序 | 插件 | 作用 |
| --- | --- | --- |
| 1 | `History` | 撤销/重做命令栈 |
| 2 | `Command` | 命令注册与默认键位 |
| 3 | `Viewport` | 视口平移/缩放/适应视图 |
| 4 | `Pointer` | 指针事件绑定与坐标换算 |
| 5 | `Clicker` | 点击分发（拖拽阈值判定/节点点击/空白点击） |
| 6 | `Exporter` | 画布导出 |
| 7 | `TextEditor` | 节点文本编辑 |
| 8 | `Selection` | 单选/多选/框选模型 |
| 9 | `Clipboard` | 剪贴板（场景注册消费方） |

插件 `install` 时各自注册能力；场景接线（编辑回调、框选命中规则等）由消费方安装后按能力键取回实例再配置。不想装配全套时，直接 `app.use(new Xxx())` 逐个安装，不必依赖本包。

## 开发

```sh
pnpm --filter @silkor/preset build
pnpm --filter @silkor/preset dev
```
