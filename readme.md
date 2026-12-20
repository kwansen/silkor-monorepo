# silkor

画布引擎与上层应用的 TypeScript monorepo：统一的渲染内核 + 可插拔能力插件，之上构建思维导图与流程图应用。

## 目录结构

```text
.
├── engine/                 画布引擎（独立发布的 @silkor/* 包）
│   ├── core/               场景树、相机、渲染调度、插件生命周期、能力契约
│   ├── plugin-*/           官方插件：命令 / 历史 / 视口 / 交互 / 选择 / 文本编辑 / 导出 / 剪贴板
│   └── preset/             一键装配全部官方插件
├── mindmap/                思维导图（lib 领域库 + web 前端）
├── flowchart/              流程图（lib 领域库 + web 前端）
├── shared/                 跨应用共享包
└── docs/                   设计说明
```

引擎架构与插件机制见 [engine/readme.md](./engine/readme.md)。

## 环境

- Node.js >= 18（引擎包）；`mindmap/web` 与 `flowchart/web` 要求 >= 22.23.4（Astro 7）
- pnpm 12.30.1（仓库已声明 `packageManager`，建议用 corepack 自动匹配）

## 开发

```sh
pnpm install                                  # 安装全部 workspace 依赖
pnpm --filter @silkor/core build              # 构建单个包
pnpm -r build                                 # 构建全部有 build 脚本的包
pnpm --filter ./mindmap/web dev               # 启动思维导图前端（Astro）
pnpm --filter ./flowchart/web dev             # 启动流程图前端（Astro）
```

## 部署

两个 web 的 `build` 会先按依赖顺序构建 workspace 依赖，再执行 Astro 构建，因此 EdgeOne 等平台可直接使用下面的命令，无需先手动构建 engine 或 lib：

```sh
pnpm --filter ./mindmap/web build     # 产物：mindmap/web/dist
pnpm --filter ./flowchart/web build   # 产物：flowchart/web/dist
```
