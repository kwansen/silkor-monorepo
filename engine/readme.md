# silkor engine

画布引擎：一个内核包 + 八个官方能力插件 + 一个预设包。包之间只通过**能力契约**协作，不依赖彼此的实现类型。

## 架构

```text
宿主 / 领域包（mindmap、flowchart）
        │  app.use(plugin)              安装插件
        ▼
      App  ── provide(key, impl)        插件注册能力
        │
        └── require(key) ──────────────► 消费方按能力键取用
```

- `@silkor/core` 定义能力键与接口、场景树、相机、渲染调度和插件生命周期。
- `@silkor/plugin-*` 提供官方实现，安装时把实现注册到能力注册表；实现可整体替换。
- `@silkor/preset` 集中声明官方插件清单与装配顺序。

消费方只 import `@silkor/core` 的契约，不 import 插件包的类型——换实现不需要改调用方。

## 包清单

| 包                                                           | 提供的能力键                                    | 职责                                       |
| ------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------ |
| [@silkor/core](./core/readme.md)                             | —                                               | 场景树、相机、渲染、能力机制、插件生命周期 |
| [@silkor/plugin-command](./plugin-command/readme.md)         | `COMMAND_CAPABILITY`                            | 命令注册、键位绑定与分发                   |
| [@silkor/plugin-history](./plugin-history/readme.md)         | `HISTORY_CAPABILITY`                            | undo/redo 双栈、历史序列化                 |
| [@silkor/plugin-viewport](./plugin-viewport/readme.md)       | `VIEWPORT_CAPABILITY`                           | 平移缩放、拟合与居中                       |
| [@silkor/plugin-interaction](./plugin-interaction/readme.md) | `POINTER_CAPABILITY`、`CANVAS_CLICK_CAPABILITY` | 指针事件与坐标换算、点击命中分发           |
| [@silkor/plugin-selection](./plugin-selection/readme.md)     | `selectionCapabilityKey<T>()`                   | 单选/多选模型、框选会话                    |
| [@silkor/plugin-text-editor](./plugin-text-editor/readme.md) | `TEXT_EDITOR_CAPABILITY`                        | 文本编辑覆盖层、IME 支持                   |
| [@silkor/plugin-exporter](./plugin-exporter/readme.md)       | `EXPORT_CAPABILITY`                             | 离屏渲染导出图片                           |
| [@silkor/plugin-clipboard](./plugin-clipboard/readme.md)     | `CLIPBOARD_CAPABILITY`                          | 复制粘贴事件管道、结构化载荷               |
| [@silkor/preset](./preset/readme.md)                         | —                                               | 一键装配全部官方插件                       |

## 快速开始

```ts
import { App, COMMAND_CAPABILITY } from "@silkor/core";
import { officialPlugins } from "@silkor/preset";

const app = new App(canvas);
for (const plugin of officialPlugins()) app.use(plugin);

const commands = app.require(COMMAND_CAPABILITY);
commands.register({ id: "demo.hello", run: () => console.log("hi") });
commands.bind("mod+h", "demo.hello");
```

只装部分插件时逐个 `app.use(new Xxx())` 即可。`app.use` 幂等；`app.uninstall(plugin)` 会调用 `dispose()` 并撤销该插件注册的能力。

## 装配顺序

`officialPlugins()` 的返回顺序即装配顺序（见 [preset](./preset/readme.md)）：

历史 → 命令 → 视口 → 指针 → 点击分发 → 导出 → 文本编辑 → 选中 → 剪贴板。

插件 `install` 时只注册能力和机制；场景接线（编辑回调、框选命中规则、剪贴板消费方等）由消费方 `app.require` 后自行配置。

## 开发

```sh
pnpm --filter @silkor/core build   # 构建单个包
pnpm --filter @silkor/core dev     # watch 模式
pnpm -r build                      # 构建全部有 build 脚本的包
```
