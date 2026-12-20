# @silkor/plugin-history

撤销/重做的命令双栈。只存命令不存快照，内存开销与变更次数成正比而非模型规模；领域无关，宿主把"变更"抽成自带 `redo` / `undo` 的可逆命令。

## 安装

```sh
pnpm add @silkor/plugin-history
```

peer 依赖 `@silkor/core`。契约（`HistoryCommand` / `HistoryCapability` / `HISTORY_CAPABILITY` / `compose`）由 core 定义。

## 用法

```ts
import { HISTORY_CAPABILITY, compose } from '@silkor/core'
import { History } from '@silkor/plugin-history'

app.use(new History({ limit: 100 }))   // 单栈容量上限，默认 100，超出丢最旧
const history = app.require(HISTORY_CAPABILITY)

history.exec({
  type: 'node.add',
  redo: () => { /* 添加节点 */ },
  undo: () => { /* 移除节点 */ },
})

history.undo()
history.redo()
```

`exec` 先执行 `redo()` 再入栈；变更已经发生（如文本编辑提交时模型已同步）时用 `record` 只入栈不执行。新变更会使既有重做分支失效。多条子变更用 `compose('type', cmdA, cmdB)` 绑成一条原子命令。

## API

| 方法 | 说明 |
| --- | --- |
| `exec(cmd)` / `record(cmd)` | 执行并入栈 / 仅入栈 |
| `undo()` / `redo()` | 返回被撤销/重做的命令，供调用方读取 `type` 触发持久化 |
| `clear()` | 清空双栈；场景销毁时调用（栈内命令可能闭包引用已销毁的场景） |
| `canUndo` / `canRedo` | 按钮禁用态与快捷键守卫 |
| `undoCount` / `redoCount` | 栈深度，供 AI 上下文等消费方 |
| `exportJSON()` / `importJSON(data, revive)` | 双栈快照；任一命令不可序列化时整体返回 null，导入时任一重建失败则不改动栈 |
| `takeStacks()` / `restoreStacks(undo, redo)` | 原栈补偿：AI 事务失败后精确回到事务前历史，事务内中间命令不入历史 |

## 开发

```sh
pnpm --filter @silkor/plugin-history build
```
