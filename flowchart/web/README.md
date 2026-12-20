# 流程图 Web Demo

`@silkio/flowchart` 领域库的演示应用：Astro 提供页面入口，Vue 组件承载画布、工具条、文档管理与 AI 侧边栏。

## 技术栈

- Astro 7 + Vue 3（整页以 `client:only="vue"` 客户端岛屿渲染，画布 API 依赖真实 DOM，无 SSR 输出）
- Tailwind CSS 4（Vite 插件）
- `@silkio/flowchart`：领域门面，`App` 与官方插件在其内部装配，UI 层只依赖公开导出
- `@silkor/web-ui`：共享 UI 与 AI 基础设施
- IndexedDB：文档持久化与自动保存

## 运行

需要 Node.js >= 22.23.4（见 `package.json` 的 `engines`）。

```sh
pnpm install
pnpm --filter ./flowchart/web dev      # 从仓库根运行
# 或进入目录后：pnpm dev
```

其他命令：

```sh
pnpm --filter ./flowchart/web build    # 构建依赖后输出到 dist/
pnpm --filter ./flowchart/web preview  # 本地预览构建产物
```

该命令会先构建 `@silkio/flowchart` 及其 workspace 依赖，再执行 Astro 构建，可直接用于 EdgeOne 等平台的构建命令。

> 两个 web 包的 `name` 相同（都是 `web`），从仓库根执行时按目录路径 `--filter ./flowchart/web` 选择，避免命中另一个应用。

## 目录结构

```text
src/
├── pages/index.astro                 页面入口，挂载 FlowChartDemo
├── components/
│   ├── FlowChartDemo.vue             宿主：装配场景、文档管理与自动保存
│   ├── FlowChartToolbar.vue          工具条（添加节点/连线、导出、AI 入口等）
│   ├── FlowChartDocs.vue             文档切换器
│   ├── AISidebar.vue                 AI 对话侧边栏
│   ├── Icon.vue / IconSprites.vue    图标组件与 SVG sprite
├── composables/useFlowChartAI.ts     AI 编辑步骤的应用与状态
├── lib/
│   ├── flowchart.ts                  示例数据、形状选项、第三方形状插件（便签）
│   ├── ai.ts                         AI 配置读取（localStorage key: flowchart-ai-config）
│   └── idb.ts                        IndexedDB 文档读写
└── styles/global.css                 全局样式与 Tailwind 入口
```

## 功能

- 节点增删改、文本编辑、拖动，连线端点/端口方向/分支标签编辑
- 内置形状：矩形、菱形、椭圆、平行四边形、六边形、数据库；示例数据演示起止 → 输入 → 判断 → 分支流程
- 第三方形状扩展：`lib/flowchart.ts` 中的 `NoteShape` 经 `SHAPE_REGISTRY_CAPABILITY` 注册"便签"形状，UI 层通过能力键装配，不接触领域内部实现
- 文档列表与自动保存（内容变化防抖落盘到 IndexedDB）
- 导出 JSON、PNG 与高清 PNG
- AI 侧边栏：按 ops 流解析编辑步骤并应用；`baseURL` / `apiKey` / `model` / `format` 配置存于浏览器 localStorage
