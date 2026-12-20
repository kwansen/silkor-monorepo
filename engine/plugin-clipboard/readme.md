# @silkor/plugin-clipboard

剪贴板机制层：画布内节点的复制、剪切与粘贴。场景只按契约注册消费方，不直接触碰剪贴板 API；复制/粘贴决策（编辑态语义、序列化、文本形状含义）全归场景。

## 安装

```sh
pnpm add @silkor/plugin-clipboard
```

peer 依赖 `@silkor/core`。契约与类型（`ClipboardCapability` / `ClipboardConsumer` / `ClipboardEntry` / `CLIPBOARD_CAPABILITY` / `SILKOR_CLIPBOARD_MIME`）由 core 定义。

## 用法

```ts
import { CLIPBOARD_CAPABILITY } from '@silkor/core'
import { Clipboard } from '@silkor/plugin-clipboard'

app.use(new Clipboard())
const clipboard = app.require(CLIPBOARD_CAPABILITY)

const unregister = clipboard.register({
  kind: 'mindmap',
  onCopy: () => ({ kind: 'mindmap', payload: snapshot, text: '大纲文本' }),
  deserialize: (entry) => { /* 还原节点 */ },
  onPasteText: ({ text }) => 'handled',
})
// 场景销毁时 unregister()
```

`ClipboardEntry` 包含 `kind`（场景判别名，防止跨场景串台）、`payload`（结构化数据）与可选的 `text` / `html`（兜底文本与可见内容）。

## API

| 方法 | 说明 |
| --- | --- |
| `register(consumer): () => void` | 注册场景消费方，重复注册同一实例幂等，返回注销函数 |
| `write(entry): Promise<void>` | 程序化写入（工具栏按钮等无 copy 事件的入口），内部缓冲镜像 + 系统剪贴板尽力写入 |
| `read(kind): Promise<ClipboardEntry \| null>` | 程序化读取，优先系统剪贴板，失败回退内部缓冲同 kind 条目 |

机制层负责 document `copy` / `paste` 事件管道与三通道编解码（自定义 MIME + `text/plain` + `text/html` 信封）；真实输入框（INPUT/TEXTAREA）一律放行原生行为。`copy` 询问各 consumer 的 `onCopy`，可返回 `ClipboardEntry` / `"native"` / `null`；`paste` 按 kind 精确分发结构化载荷，无载荷时交 `onPasteText` 决策。

core 还导出 `hasTextSelection(target)` 与 `hasDocumentTextSelection()` 两个 DOM 谓词，供场景判定"编辑态复制文字 vs 复制节点子树"复用。

## 开发

```sh
pnpm --filter @silkor/plugin-clipboard build
```
