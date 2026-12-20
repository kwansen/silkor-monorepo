# @silkor/plugin-exporter

画布内容导出：把给定节点列表（含各自可见子树）离屏渲染为一张图片。只依赖 core 的渲染管线，不依赖任何领域包，mindmap / flowchart 共用。

## 安装

```sh
pnpm add @silkor/plugin-exporter
```

peer 依赖 `@silkor/core`。契约（`ExporterCapability` / `ExportOptions` / `EXPORT_CAPABILITY`）由 core 定义。

## 用法

```ts
import { EXPORT_CAPABILITY } from '@silkor/core'
import { Exporter } from '@silkor/plugin-exporter'

app.use(new Exporter())
const blob = await app.require(EXPORT_CAPABILITY).export([root], {
  padding: 24,
  scale: 2,
  background: '#ffffff',
  type: 'image/png',
})
```

## API

| 方法 | 说明 |
| --- | --- |
| `export(nodes: Node[], options?): Promise<Blob>` | 按内容包围盒新建离屏画布，重放 Renderer 渲染管线后返回图片 Blob |

`ExportOptions`：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `padding` | `24` | 内容四周留白（世界坐标像素） |
| `scale` | `2` | 导出缩放倍数（相对世界坐标，与当前视口无关） |
| `background` | 透明 | CSS 颜色值 |
| `type` | `image/png` | 可选 `image/jpeg` / `image/webp` |

不可见节点连同子树整体跳过（折叠子树、隐藏连线天然不进入导出）；DOM 覆盖层（编辑框、选框、拖拽反馈）不进入导出。给定节点均不可见时抛出错误。

## 开发

```sh
pnpm --filter @silkor/plugin-exporter build
```
