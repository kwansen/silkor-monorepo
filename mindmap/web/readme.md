# 思维导图 Web Demo

`@silkio/mindmap` 领域库的演示应用：Astro 提供页面入口，Vue 组件承载画布、工具条、文档管理与 AI 侧边栏。

## 技术栈

- Astro 7 + Vue 3（整页以 `client:only="vue"` 客户端岛屿渲染，画布 API 依赖真实 DOM，无 SSR 输出）
- Tailwind CSS 4（Vite 插件）
- `@silkor/core` + `@silkor/preset`：装配 `App` 与全部官方插件
- `@silkio/mindmap`：思维导图领域逻辑
- `@silkor/web-ui`：共享 UI 与 AI 基础设施
- IndexedDB：文档持久化与自动保存

## 运行

需要 Node.js >= 22.23.4（见 `package.json` 的 `engines`）。

```sh
pnpm install
pnpm --filter ./mindmap/web dev       # 从仓库根运行
# 或进入目录后：pnpm dev
```

其他命令：

```sh
pnpm --filter ./mindmap/web build     # 构建依赖后输出到 dist/
pnpm --filter ./mindmap/web preview   # 本地预览构建产物
```

该命令会先构建 `@silkio/mindmap` 及其 workspace 依赖，再执行 Astro 构建，可直接用于 EdgeOne 等平台的构建命令。

> 两个 web 包的 `name` 相同（都是 `web`），从仓库根执行时按目录路径 `--filter ./mindmap/web` 选择，避免命中另一个应用。

## 目录结构

```text
src/
├── pages/index.astro                 页面入口，挂载 MindMapDemo
├── components/
│   ├── MindMapDemo.vue               宿主：装配 App/插件、挂载场景、文档管理与自动保存
│   ├── MindMapToolbar.vue            工具条（布局、连线样式、导出、AI 入口等）
│   ├── MindMapDocs.vue               文档切换器
│   ├── AISidebar.vue                 AI 对话侧边栏
│   └── IconSprites.vue               SVG 图标 sprite
├── composables/useMindMapAI.ts       AI 编辑步骤的应用与状态
├── lib/
│   ├── mindmap.ts                    级数样式、示例数据、布局/连线选项、下载工具
│   └── ai.ts                         AI 配置读取（localStorage key: mindmap-ai-config）
├── idb.ts                            IndexedDB 文档读写
└── styles/global.css                 全局样式与 Tailwind 入口
```

## 功能

- 节点增删改、文本编辑、折叠/展开、拖动与自动布局（横向/左向/双向/组织结构）
- 贝塞尔曲线 / Z 字折线 / 圆角折线三种连线样式
- 撤销/重做、框选、复制粘贴，由 `@silkor/preset` 一键装配
- 文档列表与自动保存（内容变化防抖落盘到 IndexedDB）
- 导出 JSON、PNG 与高清 PNG
- AI 侧边栏：按 ops 流解析编辑步骤并应用；`baseURL` / `apiKey` / `model` / `format` 配置存于浏览器 localStorage
