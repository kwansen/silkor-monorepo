# @silkor/plugin-text-editor

画布内文本编辑插件：在文本节点上挂载可编辑覆盖层，输入实时同步，支持 IME 与粘贴。覆盖层只有"隐藏/显示"两态——隐藏时文字由 canvas 渲染（空缓冲、透明沉底，仍可聚焦接收键盘/IME），显示时接管文字渲染；激活/编辑等业务语义由消费方自行建模。

## 安装

```sh
pnpm add @silkor/plugin-text-editor
```

peer 依赖 `@silkor/core`。契约（`TextEditorCapability` / `EditableText` / `TEXT_EDITOR_CAPABILITY`）由 core 定义；`EditableText` 是最小结构契约，自定义可编辑节点实现同名字段即可接入。

## 用法

```ts
import { TEXT_EDITOR_CAPABILITY } from '@silkor/core'
import { TextEditor } from '@silkor/plugin-text-editor'

app.use(new TextEditor({
  onInput: (text) => { /* 触发布局重算 */ },
  canEdit: (node) => node.visible,
}))

const editor = app.require(TEXT_EDITOR_CAPABILITY)
editor.onActivate = (text) => editor.start(text)  // 点击文本节点后挂载覆盖层
```

`install(app, canvas)` 会包装 `app.add`，使后续加入的节点树自动绑定点击激活；`dispose()` 还原包装并撤销全部监听。

## API

| 方法 | 说明 |
| --- | --- |
| `start(text)` | 挂载隐藏覆盖层并聚焦；重复调用先卸载旧的 |
| `show(options?)` | 显示覆盖层接管渲染；`fill: true` 填入节点文本（点击路径），`false` 保持空缓冲（打字/IME/粘贴路径）；`point` 为点击屏幕坐标，用于把光标折叠到对应字符位置 |
| `hide()` | 清空缓冲、文字交还 canvas，重新聚焦（覆盖层保持挂载） |
| `stop()` | 移除覆盖层 |
| `reposition()` | 布局变化后重新对齐覆盖层位置与缩放 |
| `bind(node)` | 为新增节点绑定点击激活 |
| `hasFocus()` | 覆盖层是否持有焦点（未聚焦时键盘由外部全局处理器接管） |

场景接线回调（公开可写）：`onInput`、`onEditStart`、`onEditEnd`、`onActivate`；策略注入：`canEdit`（默认绑定 `Text` 节点）、`shouldReleasePaste`（默认放行携带 silkor 节点载荷的粘贴事件给剪贴板插件）。

## 开发

```sh
pnpm --filter @silkor/plugin-text-editor build
```
