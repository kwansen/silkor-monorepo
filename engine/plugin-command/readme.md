# @silkor/plugin-command

命令注册、键位绑定与分发。机制层、领域无关：宿主把动作注册为命令（id + run + enabled），插件在 `document` 上统一分发；应用层工具栏与第三方插件按能力键复用命令、重绑键位。

## 安装

```sh
pnpm add @silkor/plugin-command
```

peer 依赖 `@silkor/core`。契约（`CommandDefinition` / `CommandCapability` / `COMMAND_CAPABILITY`）由 core 定义，消费方按能力键取用，不 import 本包类型。

## 用法

```ts
import { COMMAND_CAPABILITY } from '@silkor/core'
import { Command } from '@silkor/plugin-command'

app.use(new Command())
const commands = app.require(COMMAND_CAPABILITY)

commands.register({
  id: 'demo.clear',
  title: '清空',
  run: () => { /* ... */ },
  enabled: () => true,
})
commands.bind('mod+shift+k', 'demo.clear')
```

`id` 为开放字符串，建议带领域命名空间（如 `mindmap.undo`）。同 id 重复注册视为替换；`enabled` 为 false 时 `execute` 跳过。

## API

| 方法 | 说明 |
| --- | --- |
| `register(cmd)` / `unregister(id)` / `has(id)` | 命令注册与查询，注销时会解绑指向它的键位 |
| `execute(id): boolean` | 执行命令，返回是否实际执行 |
| `list(): readonly CommandDefinition[]` | 命令发现，供工具栏/菜单按 id 关联 |
| `bind(combo, id)` / `unbind(combo)` | 键位绑定，`mod` 在 mac 解析为 meta、其余平台为 ctrl；修饰键次序无关，同 combo 重复绑定视为替换 |
| `guard` | 分发前置守卫，返回 false 时该次 keydown 不分发（如编辑态放行输入框原生行为）；null 表示不设限 |

`dispose()` 撤销监听并清空注册表，幂等、可重装。

## 开发

```sh
pnpm --filter @silkor/plugin-command build
```
