# @silkor/core

silkor 画布内核：场景树、相机、渲染调度、插件生命周期与能力契约。

## 安装

```sh
pnpm add @silkor/core
```

## 核心概念

| 概念                 | 说明                                                             |
| -------------------- | ---------------------------------------------------------------- |
| `App`                | 场景入口：持有画布、节点树与插件/能力注册表                      |
| `Node`               | 场景节点，支持父子结构、可见性与 `hitNode` 命中                  |
| `Camera`             | 视口状态（平移/缩放）的唯一属主，负责世界坐标与屏幕坐标换算      |
| `Renderer`           | 渲染调度，支持快照位图缓存                                       |
| `Plugin`             | `install(app, canvas)` / `dispose()`；`app.use` 幂等安装         |
| `CapabilityRegistry` | 能力键 → 实现的注册表，提供 `provide` / `capability` / `require` |

## 用法

```ts
import { App, Rect } from "@silkor/core";

const app = new App(canvas);
app.add(new Rect({ x: 0, y: 0, width: 100, height: 60, fill: "#fff" }));

app.use(myPlugin);
const api = app.require(MY_CAPABILITY); // 未注册时抛错
const maybe = app.capability(MY_CAPABILITY); // 未注册返回 undefined
```

`listCapabilities()` 可枚举当前已注册能力。

## 能力契约

契约（能力键 + 接口）统一由 core 定义与命名，实现由插件提供、可被替换；消费方按能力键取用，不 import 实现包类型。

| 键                            | 接口                     | 官方实现           |
| ----------------------------- | ------------------------ | ------------------ |
| `COMMAND_CAPABILITY`          | `CommandCapability`      | plugin-command     |
| `HISTORY_CAPABILITY`          | `HistoryCapability`      | plugin-history     |
| `VIEWPORT_CAPABILITY`         | `ViewportCapability`     | plugin-viewport    |
| `POINTER_CAPABILITY`          | `PointerCapability`      | plugin-interaction |
| `CANVAS_CLICK_CAPABILITY`     | `CanvasClickCapability`  | plugin-interaction |
| `selectionCapabilityKey<T>()` | `SelectionCapability<T>` | plugin-selection   |
| `TEXT_EDITOR_CAPABILITY`      | `TextEditorCapability`   | plugin-text-editor |
| `EXPORT_CAPABILITY`           | `ExporterCapability`     | plugin-exporter    |
| `CLIPBOARD_CAPABILITY`        | `ClipboardCapability`    | plugin-clipboard   |

`compose(type, ...commands)` 与 `CompositeCommand` 也由 core 提供，用于把多条历史命令绑成一条原子命令（redo 正序、undo 逆序）。

## 内置节点

`ShapeNode`、`Rect`、`Ellipse`、`Circle`、`Triangle`、`Parallelogram`、`Text`、`Edge`。

## 开发

```sh
pnpm --filter @silkor/core build   # tsc -p tsconfig.json
```
