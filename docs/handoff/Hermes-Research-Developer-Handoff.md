# Hermes Research 桌面端二次开发与能力继承交接手册

> 交接基线：Hermes Research `0.17.0-internal.6`  
> 上游基线：NousResearch/hermes-agent `477c08b44766ace8b890faa72bf82ecbcf2b3ba8`  
> Biomedical Runtime：`0.2.2`  
> GNT Pipeline Plugin：`0.2.1`  
> Canvas Artifact Plugin：`0.3.1`  
> 交接日期：2026-07-30  
> 使用范围：公司内部研发与测试；所有罕见病分析结果仅供科研使用，不构成临床诊断

---

## 1. 这份交接包含什么

这套工程不是单纯换了一套 CSS，而是在 Hermes Desktop 上形成了一个可持续扩展的生物医学科研 AI Agent 产品层。交接内容分为五类：

1. **完整 macOS 应用**：安装后直接得到 Hermes Research 品牌、Biomedical Research 主题、文件预览、Canvas、罕见病诊断模式和内置运行时。
2. **可审计主题工具包**：通过源码补丁把定制能力应用到指定的 Hermes 上游源码，不修改 `app.asar`。
3. **UI 无关的业务插件**：GNT Pipeline 与 Canvas Artifact 均以 Hermes Plugin 形式存在，可同时服务 Desktop、Agent API 和未来 Dashboard。
4. **源码快照**：包含当前所有已修改和新增的源文件，但不包含 `.env`、API Key、患者数据、会话数据库、构建缓存和依赖目录。
5. **本交接手册**：说明架构、主题修改、上游继承、Web 能力迁移、测试、打包、部署、安全边界和后续开发建议。

### 1.1 接手人优先阅读顺序

1. 阅读本手册第 2～4 章，理解系统边界。
2. 安装 DMG，体验实际交互。
3. 解压源码快照，从 `apps/desktop/src/themes/presets.ts` 和 `apps/desktop/src/styles.css` 开始定位主题。
4. 阅读 `theme-kit/README.md`，理解补丁式安装和运行时注入。
5. 阅读 `theme-kit/plugins/gnt-pipeline/README.md` 与 `skills/research/genet/SKILL.md`，理解罕见病 GeneT Skill 主路径、业务请求、异步任务和持久化。
6. 阅读 `apps/canvas/UPSTREAM.md` 与 `skills/creative/canvas/SKILL.md`，理解 Canvas 的来源、许可证和受限运行时。
7. 在改代码之前跑完第 13 章的测试基线。

---

## 2. 当前产品能力概览

### 2.1 品牌与主题

- 产品名：**Hermes Research**
- 副标题：**Biomedical AI Agent**
- 独立 Bundle ID：`com.hermesresearch.desktop.internal`
- 默认主题：`Biomedical Research`
- 视觉方向：Codex 式中性界面，生物医学蓝/青色作为低强度信号色
- 品牌图形：DNA/基因双螺旋标记
- 支持浅色与深色主题
- 原始 Hermes 其他主题仍保留，不受 Biomedical 主题 CSS 影响

### 2.2 桌面交互

- Codex 式大圆角输入框
- 简洁的上下两行 Composer 结构
- 右对齐用户消息气泡
- 文档式 Assistant Transcript
- 设置页左侧导航与模块化设置卡片
- 右侧文件预览 Tab
- 自动收集本轮生成的文件产物
- 点击 Markdown 文件链接、行内路径或工具产物即可打开预览
- 文件预览时隐藏整个工作区目录树，避免暴露无关本地目录

### 2.3 生物医学业务

- **主路径：`GeneT` Skill**（Capabilities → Skills 中启用；`/genet` 或 Composer **GeneT Skill**）
- 普通 Composer 负责聊天与附件；GeneT Skill 按钮仅插入 `/genet` 快捷调用
- 仅病例、单样本 VCF、Trio 家系三种模式（由 Skill + Plugin 契约约束）
- Trio 固定为先证者/父亲/母亲三人一一对应
- 支持 `.vcf` 和 `.vcf.gz`
- 会话工作区文件引用，不允许 Agent 任意改写上传文件路径
- Plugin/Adapter 确定性构造 GNT Pipeline API 请求
- 异步任务、进度恢复、终态持久化和 `partial_success`
- 专用 GNT 结果组件和动态知识图
- 结果完成后由 Agent 按 Skill 规则做简短科研解释，不重复整份结构化结果

### 2.4 Canvas

- `/canvas` 技能
- `@hermes/canvas` 组件库
- 受限 TypeScript/TSX 编译
- 右侧沙箱预览
- Canvas 源文件保存到当前项目 `.hermes/canvases/`
- 支持表格、折线图、证据图、DAG、科研卡片和状态保持
- Canvas 不能任意访问网络、Node、Electron、iframe 或其他本地文件

---

## 3. 总体技术架构

```mermaid
flowchart LR
    U[用户] --> S["/genet GeneT Skill"]
    U --> C[Desktop Composer 辅助表单]
    C --> S
    S --> W[会话工作区与附件暂存]
    S --> G[Hermes Gateway / Agent Loop]
    G --> L[LLM 与通用工具]
    G --> P[Hermes Plugin Registry]
    P --> GP[gnt-pipeline Plugin / Adapter]
    GP --> DB[(本地 tasks.db)]
    GP --> API[公司 GNT Pipeline API :9809]
    API --> GP
    GP --> T[GntPipelineTool 专用结果卡]
    T --> KG[动态知识图]
    T --> CA[确定性 GNT Result Canvas]
    P --> CP[canvas-artifact Plugin]
    CP --> CC[受限 Canvas Compiler]
    CC --> RP[右侧沙箱 Preview]
    D[未来 Dashboard / Agent API] --> P
```

### 3.1 分层原则

| 层 | 主要职责 | 是否依赖 Desktop UI |
|---|---|---|
| Theme / Product UI | 颜色、排版、品牌、Composer、设置、结果卡和文件预览 | 是 |
| Desktop Electron Host | 本地文件读取、Canvas 编译、预览窗口、运行时安装 | 是 |
| Gateway / Agent Loop | 会话、工具调用、流式事件、结果持久化、Agent 后续解释 | 否 |
| Plugin / Adapter | 业务校验、API 请求、异步轮询、状态归一化、SQLite | 否 |
| Remote Pipeline | 医学/生信业务计算 | 否 |
| Dashboard / Agent API | 复用 Plugin REST API 与任务状态 | 不依赖 Desktop |

最重要的架构约束是：**业务调用逻辑不能写进 React 组件。** React 只负责收集用户输入、展示结构化状态和调用 Plugin REST；请求字段、文件身份、API 路径、轮询、重试和结果归一化必须由 Plugin/Adapter 控制。

### 3.2 一次罕见病请求的完整链路

1. 用户在 Composer 选择分析模式和参考基因组。
2. 用户输入病例描述并上传 VCF。
3. Desktop 先校验数量、扩展名和家系角色。
4. Hermes 把附件复制到当前会话工作区，得到稳定的 `@file:` 引用。
5. `buildGntAgentPrompt()` 生成隐藏的 `request-v1` 指令，用户可见消息仍然只有原始病例描述。
6. Gateway 识别 `<HERMES_GNT_PIPELINE_REQUEST>`，在普通 Agent 推理前直接调用一次 `gnt_pipeline_diagnose`。
7. Plugin 再次执行服务端校验，解析工作区文件，禁止路径逃逸和符号链接逃逸。
8. Adapter 确定性生成 multipart 请求，并调用远程 `/pipeline/run`。
9. Plugin 立即返回 `queued`，同时把工具调用、Pipeline Task ID 和审计元数据写入 SQLite。
10. 后台线程轮询 `/pipeline/task/{task_id}`。
11. Desktop 结果卡通过稳定的 `tool_call_id` 恢复进度；刷新或重启后仍能继续展示。
12. 终态写回同一条工具结果，不创建第二张卡。
13. 完成后生成结构化结果卡、动态知识图和 GNT Canvas。
14. Agent 只补充最多 6 条生物学意义、证据边界和后续科研建议。

---

## 4. 代码目录与责任边界

### 4.1 关键目录

```text
hermes-agent-codex-theme/
├── apps/
│   ├── desktop/                    # Electron + React 桌面端
│   └── canvas/                     # @hermes/canvas 组件与运行时
├── skills/creative/canvas/         # /canvas Skill 与参考规范
├── skills/research/genet/          # GeneT Skill（/genet）
├── theme-kit/                      # 可审计补丁、安装器、插件与服务器补丁
│   ├── patches/
│   ├── plugins/
│   │   ├── gnt-pipeline/
│   │   └── canvas-artifact/
│   └── server-patches/
├── tui_gateway/server.py           # Desktop Gateway、会话与 GNT 直通逻辑
├── agent/                           # Agent 核心及 Skill/工具展示扩展
├── tests/                           # Python 回归测试
└── docs/handoff/                    # 本交接文档
```

### 4.2 主题相关文件

| 文件 | 作用 |
|---|---|
| `apps/desktop/src/themes/presets.ts` | Biomedical 主题颜色、暗色、字体和默认主题 |
| `apps/desktop/src/styles.css` | 主题专属布局、Composer、设置页、Transcript、结果卡外观 |
| `apps/desktop/src/components/chat/intro.tsx` | 首页品牌、研究提问和四阶段工作流 |
| `apps/desktop/src/app/chat/sidebar/index.tsx` | 侧栏品牌锁定区 |
| `apps/desktop/src/app/settings/*` | Codex 式设置页布局与模块 |
| `apps/desktop/assets/hermes-research-icon.svg` | 可编辑的品牌图标源 |
| `apps/desktop/assets/icon.icns` | macOS 图标 |
| `apps/desktop/assets/icon.ico` | Windows 图标 |
| `apps/desktop/assets/icon.png` | 通用图标 |

### 4.3 罕见病业务文件

| 文件 | 作用 |
|---|---|
| `apps/desktop/src/lib/gnt-pipeline.ts` | 前端类型与（可选）隐藏请求构造 |
| `apps/desktop/src/store/gnt-pipeline.ts` | 遗留 Composer 状态（已不再驱动专用 UI） |
| `apps/desktop/src/components/assistant-ui/tool/gnt-pipeline.tsx` | 专用进度与结果组件 |
| `apps/desktop/src/components/assistant-ui/tool/gnt-knowledge-graph.tsx` | 动态知识图 |
| `theme-kit/plugins/gnt-pipeline/gnt_pipeline/contract.py` | 服务端请求契约与严格角色校验 |
| `theme-kit/plugins/gnt-pipeline/gnt_pipeline/adapter.py` | 工作区文件解析和上传映射 |
| `theme-kit/plugins/gnt-pipeline/gnt_pipeline/client.py` | 远程 API Client |
| `theme-kit/plugins/gnt-pipeline/gnt_pipeline/service.py` | 异步任务与轮询 |
| `theme-kit/plugins/gnt-pipeline/gnt_pipeline/store.py` | SQLite 持久化 |
| `theme-kit/plugins/gnt-pipeline/gnt_pipeline/normalizer.py` | `done/partial_success/error` 归一化 |
| `theme-kit/plugins/gnt-pipeline/dashboard/plugin_api.py` | Desktop/Dashboard 共用 REST 接口 |

### 4.4 Canvas 相关文件

| 文件 | 作用 |
|---|---|
| `apps/canvas/src/` | Canvas 组件、图表、DAG、证据图和主题 |
| `apps/desktop/electron/canvas-compiler.ts` | 受限编译器与导入白名单 |
| `apps/desktop/electron/canvas-host.tsx` | 沙箱预览 Host |
| `apps/desktop/electron/canvas-preload.ts` | 最小化安全桥 |
| `theme-kit/plugins/canvas-artifact/` | UI 无关的 Canvas 创建/更新/校验插件 |
| `skills/creative/canvas/SKILL.md` | Agent 使用 Canvas 的完整规则 |

---

## 5. 如何修改主题

### 5.1 修改主题色

优先修改 `apps/desktop/src/themes/presets.ts` 中的 `biomedicalTheme`。当前核心色值：

```ts
ring: '#2A7195'
midground: '#2A7195'
darkColors.ring: '#5BC8BF'
darkColors.midground: '#5BC8BF'
background: '#F9F9F9'
card: '#FFFFFF'
darkColors.background: '#000000'
darkColors.card: '#181818'
```

建议保持以下规则：

- 主体界面以中性色为主，强调色只用于图标、焦点、业务模式和状态。
- 不要给大面积内容卡加高饱和蓝绿背景。
- 浅色模式文字至少保持 WCAG 可读对比度。
- 业务色与状态色分开：主题蓝/青不代替错误红、警告黄和成功绿。

### 5.2 修改主题布局

布局定制集中在 `apps/desktop/src/styles.css`，所有 Biomedical 专属规则都应带作用域：

```css
:root[data-hermes-theme='biomedical'] ...
:root.dark[data-hermes-theme='biomedical'] ...
```

这样可以保证 Nous、Midnight、Mono 等原始主题不被污染。不要使用无作用域的全局选择器覆盖整个 Hermes。

常用定位方式：

```bash
rg \"data-slot='composer\" apps/desktop/src/styles.css
rg \"biomedical-sidebar\" apps/desktop/src
rg \"settings-module\" apps/desktop/src
rg \"gnt-pipeline-tool\" apps/desktop/src
```

### 5.3 修改品牌图标

1. 先修改 `apps/desktop/assets/hermes-research-icon.svg`。
2. 生成 `icon.png`、`icon.icns` 和 `icon.ico`。
3. macOS 菜单栏/应用图标使用 `icon.icns`。
4. Windows 打包使用 `icon.ico`。
5. React 内部 DNA 图标通常来自 Tabler Icons；产品主图标与应用包图标应保持同一轮廓语言。

不要只替换 `/Applications/Hermes Research.app` 里的图标文件。那种修改无法进入源码、下一次构建会丢失，也可能破坏签名。

### 5.4 修改首页

首页实现位于 `apps/desktop/src/components/chat/intro.tsx`。建议首页只保留：

- 产品身份
- 一个核心研究问题
- 一句能力说明
- Retrieve / Connect / Analyze / Reproduce 工作流
- Composer

目前已经移除了四个宣传式任务卡，避免首页看起来像模板市场。

### 5.5 修改 Composer

通用 Composer 在：

```text
apps/desktop/src/app/chat/composer/index.tsx
apps/desktop/src/app/chat/composer/hooks/use-composer-queue.ts
apps/desktop/src/app/chat/hooks/use-composer-actions.ts
```

罕见病专用逻辑已迁到 Skill，不再使用独立 Composer 面板：

```text
skills/research/genet/SKILL.md
```

修改时必须同时验证：

- 普通聊天模式
- `/genet`（GeneT Skill）调用
- Capabilities → Skills 中启用/禁用
- 右侧预览打开后的窄宽度
- 小窗口尺寸
- 深色模式
- 附件上传、替换和移除

### 5.6 修改设置页

设置页通过共享的 `data-slot` 组织视觉结构。优先修改共享 Primitive，不要为每个页面复制 CSS：

```text
apps/desktop/src/app/settings/index.tsx
apps/desktop/src/app/settings/primitives.tsx
apps/desktop/src/app/overlays/overlay-split-layout.tsx
```

每个设置模块应有一个明确分组背景，行之间使用细分隔线，而不是给整个窗口加一层半透明遮罩。

---

## 6. 如何继承和同步 Hermes 上游

### 6.1 当前基线

本定制基于：

```text
https://github.com/NousResearch/hermes-agent
commit 477c08b44766ace8b890faa72bf82ecbcf2b3ba8
desktop package 0.17.0
```

当前交付源码包含大量未提交的定制工作树变更。接手时不要只执行 `git pull`，否则很容易覆盖或混淆定制层。

### 6.2 推荐分支模型

建议接手后建立：

```text
upstream/main                 # 只跟踪 NousResearch 官方
company/hermes-research       # 公司长期定制主分支
feature/<name>                # 业务功能分支
release/internal-x            # 内测发布分支
```

首次整理：

```bash
git remote rename origin local-base
git remote add upstream https://github.com/NousResearch/hermes-agent.git
git fetch upstream
git switch -c company/hermes-research
git add <确认后的定制文件>
git commit -m "feat: establish Hermes Research internal baseline"
```

交接包里的源码快照没有 API Key，但仍建议在公司 Git 仓库中重新初始化并做一次安全扫描后再提交。

### 6.3 合并上游的正确顺序

1. 在干净分支更新 `upstream/main`。
2. 创建临时升级分支。
3. 先合并纯 Theme Token 与品牌层。
4. 再合并文件预览和 Canvas Host。
5. 再合并 Gateway/Plugin 相关改动。
6. 最后合并罕见病 Composer 和专用结果组件。
7. 每层单独跑测试并生成截图。
8. 冲突解决完成后重新生成 `theme-kit/patches/biomedical-research.patch`。

不要把整个定制作为一个超大冲突一次性解决。主题、文件预览、Canvas、GNT Plugin 应视为四个相对独立的能力包。

### 6.4 补丁模式

`theme-kit/patch-files.txt` 是允许进入主题补丁的源文件清单。更新源码后运行：

```bash
.venv/bin/python theme-kit/regenerate_patch.py
```

然后在一份干净的指定上游源码上验证：

```bash
git apply --check theme-kit/patches/biomedical-research.patch
```

`git apply --check` 不通过时，不要强制安装；应更新补丁和冲突处理逻辑。

### 6.5 为什么不直接改 `app.asar`

- `app.asar` 是构建产物，不是源码。
- 更新 Hermes 后会全部消失。
- 难以 Code Review。
- 容易破坏 Electron Integrity 和签名。
- 无法可靠生成 Windows/Linux 对应版本。

所有长期修改必须发生在源码层，再走 Hermes 自己的构建管线。

---

## 7. 如何把网页端能力继承进 Hermes

### 7.1 不要迁移整个网页

网页端能力通常由三部分组成：

1. **业务输入模型**：用户输入、文件、模式、参数。
2. **后端调用与任务状态**：请求构造、上传、轮询、错误、重试、持久化。
3. **可视化组件**：进度、表格、知识图、结果解释。

正确迁移方式不是把 Web 页面 iframe 进 Desktop，也不是把 Web React 组件全部复制，而是把这三部分拆开：

```text
Web 表单
  ↓ 提炼
版本化 Request Contract
  ↓
UI 无关 Plugin / Adapter
  ↓
版本化 Task / Result Contract
  ↓
Desktop 专用组件 + Dashboard 专用组件
```

### 7.2 迁移步骤

#### 第一步：冻结接口契约

为业务定义：

- `request-v1`
- `task-v1`
- `tool-result-v1`

JSON Schema 放在 Plugin `contracts/` 中。字段变化通过新增版本兼容，不直接破坏旧字段。

#### 第二步：把请求构造移入 Adapter

Agent 不应自由拼接 HTTP 请求。Adapter 负责：

- 模式映射
- 固定策略参数
- 家系角色
- 文件字段名
- 参考基因组映射
- API 路径
- Header 和鉴权
- 重试与超时

GNT 示例中，前端传 `GRCh37`，Adapter 转成远程 API 的 `hg19`；`auto` 则不发送参考基因组字段。

#### 第三步：复用 Hermes 会话工作区

用户上传文件后，Desktop 先把文件放进会话工作区。Plugin 只接受工作区引用，不接受任意外部绝对路径。

安全要求：

- resolve 后仍位于工作区根目录
- 拒绝 `..`
- 拒绝符号链接逃逸
- 校验扩展名和文件头
- 限制压缩前后大小
- 日志不保存原病例文本与本地绝对路径

#### 第四步：任务异步化

耗时业务必须立即返回 Task ID：

```json
{
  "schema_version": "task-v1",
  "status": "queued",
  "tool_call_id": "stable-correlation-id",
  "pipeline_task_id": "remote-task-id"
}
```

前端按稳定 `tool_call_id` 恢复，不依赖当前内存流。Plugin 用 SQLite 保存任务，使应用重启后仍能恢复。

#### 第五步：定义部分成功

多模块 Pipeline 不应因为一个可选模块失败而丢掉全部结果：

- `done`：所有要求模块完成
- `partial_success`：候选变异/图谱等核心结果可用，但部分推理模块失败
- `error`：核心流程不可用

缺少服务器依赖属于管理员环境错误，不能显示为用户可重试。只有服务端明确返回 `retryable: true` 的暂时性错误才能开放单模块重试。

#### 第六步：做专用 Tool 组件

在 `message-parts.tsx` 中按 `toolName` 选择组件：

```tsx
if (props.toolName === 'gnt_pipeline_diagnose') {
  return <GntPipelineTool {...props} />
}
```

结果组件只读取标准化契约，不直接依赖远程 Pipeline 私有 JSON。完整大结果通过 Plugin REST 按需读取，避免把大图谱注入 LLM 上下文。

#### 第七步：复用到 Dashboard

Dashboard 复用：

- 同一 Plugin
- 同一 SQLite/数据库模型
- 同一 Request/Task/Result Contract
- 同一 REST 路由
- 同一鉴权与审计策略

Dashboard 只需要重新实现 UI，不需要复制 Python 业务逻辑。现有 GNT 路由：

```text
GET  /api/plugins/gnt-pipeline/health
GET  /api/plugins/gnt-pipeline/tasks/by-tool-call/{tool_call_id}
GET  /api/plugins/gnt-pipeline/tasks/by-tool-call/{tool_call_id}/result
POST /api/plugins/gnt-pipeline/tasks/by-tool-call/{tool_call_id}/retry
GET  /api/plugins/gnt-pipeline/tasks/by-pipeline-id/{pipeline_task_id}
```

### 7.3 从 `/Users/a8/Desktop/fable5/web` 迁移时的判断标准

| Web 端内容 | 迁移位置 |
|---|---|
| 表单字段和选择项 | Desktop Composer / Dashboard Form |
| 字段间确定性校验 | 共享 Contract + Adapter |
| API URL、Header、multipart | Plugin Client |
| 任务轮询 | Plugin Service |
| Task ID 与结果缓存 | Plugin Store |
| 模块状态归一化 | Plugin Normalizer |
| 表格、图谱、状态卡 | 各端专用 UI |
| 用户输入审核 | 优先使用 Hermes 已配置 LLM 或确定性规则；不要携带 Web 私有 API Key |
| DeepSeek/OpenAI Key | 由部署环境或用户配置管理，不进入安装包和源码 |

---

## 8. GNT Pipeline Plugin 设计

### 8.1 模式契约

| 模式 | `analysis_mode` | 文件要求 |
|---|---|---|
| 仅病例 | `phenotype_only` | 0 个 VCF |
| 单样本 | `single` | `vcf` 恰好 1 个 |
| Trio 家系 | `family` | `proband_vcf`、`father_vcf`、`mother_vcf` 各 1 个 |

前端和 Plugin 都会校验。前端校验用于用户体验，Plugin 校验才是安全边界。

### 8.2 远程配置

默认：

```bash
GNT_PIPELINE_URL=http://10.49.35.235:9809
```

可选：

```bash
GNT_PIPELINE_API_KEY=...
GNT_PIPELINE_STATE_DB=...
GNT_PIPELINE_POLL_SECONDS=2
GNT_PIPELINE_MAX_RUNTIME_SECONDS=7200
GNT_PIPELINE_MAX_UPLOAD_BYTES=2147483648
GNT_PIPELINE_MAX_DECOMPRESSED_UPLOAD_BYTES=2147483648
```

安装包只内置 URL 默认值，不内置 API Key。

### 8.3 VCF 兼容处理

当前远程服务会把上传文件标准化为 `input.vcf` 后按文本读取。为了避免把 gzip 字节误当 UTF-8 文本，Plugin 对 `.vcf.gz` 采用流式解压到匿名临时文件，再以普通 `.vcf` multipart 上传。

限制：

- 大文件分块读取
- 超过解压上限立即停止
- 请求结束后临时文件立即销毁
- 不在插件目录持久化患者 VCF 副本

### 8.4 MedReason 与部分成功

如果 MedReason 缺少 `langchain_openai`：

- 候选变异、HPO 和知识图仍然展示
- BioReason 成功结果仍然展示
- CrossValidation 可标记为 skipped
- 总体状态为 `partial_success`
- 原始包错误折叠在“技术详情”
- 不显示用户重试按钮

服务器修复参考：

```text
theme-kit/server-patches/gnt-pipeline-medreason/
```

必须在运行 9809 的同一个 Python/容器环境中安装依赖，不能在 Desktop 的 Python 中修。

---

## 9. Canvas 架构与扩展

### 9.1 来源与许可证

Canvas 的设计参考 Cursor 官方 MIT Canvas Skill，并以社区 MIT 实现作为兼容起点，已 Fork 成公司自己的 `@hermes/canvas`。许可证与来源记录：

```text
apps/canvas/LICENSE
apps/canvas/UPSTREAM.md
```

保留这些文件是后续分发的必要条件。

### 9.2 Canvas 安全模型

允许：

- `@hermes/canvas`
- React 安全子集
- 内联的已验证结构化数据
- Host 提供的“打开文件”和“准备草稿”动作

禁止：

- 任意 npm 包
- Node.js API
- Electron API
- 网络请求
- `<script>`、`iframe`
- 动态读取其他本地文件
- 未验证的 HTML 注入

### 9.3 新增 Canvas 组件

1. 在 `apps/canvas/src/` 添加组件。
2. 从 `apps/canvas/src/index.tsx` 显式导出。
3. 更新 `skills/creative/canvas/references/component-api.md`。
4. 为渲染和交互添加测试。
5. 更新受限编译器允许的导入，不要直接开放任意模块。
6. 运行 Skill 校验脚本和 Desktop 编译测试。

### 9.4 Canvas 与业务结果

确定性业务结果不应让 LLM自由“设计”全部页面。推荐：

- Plugin 返回结构化数据。
- Desktop 用确定性代码生成业务 Canvas。
- Agent 生成的 `/canvas` 用于探索性可视化。
- 真实患者、基因、HPO、PMID 和评分必须原样映射，不允许为了视觉丰富编造数据。

---

## 10. Desktop 内置 Biomedical Runtime

### 10.1 为什么需要运行时

DMG 不能只包含前端，否则目标机器仍然缺少：

- Gateway 的 GNT 直通逻辑
- GNT Pipeline Skill
- GeneT Skill（`/genet`）
- GNT Pipeline Plugin
- Canvas Artifact Plugin
- Canvas 编译器后端覆盖

`apps/desktop/scripts/build-biomedical-runtime.mjs` 在构建时生成版本化 payload 和 SHA-256 manifest。Electron 首次启动时由 `biomedical-runtime.ts` 安装到 Hermes Home。

### 10.2 安装位置

默认 Hermes Home：

```text
~/.hermes/
```

主要内容：

```text
~/.hermes/.hermes-research-installed.json
~/.hermes/skills/creative/canvas/
~/.hermes/skills/research/genet/
~/.hermes/plugins/gnt-pipeline/
~/.hermes/plugins/canvas-artifact/
~/.hermes/gnt-pipeline/tasks.db
```

覆盖 Hermes 源码的文件安装到：

```text
~/.hermes/hermes-agent/
```

### 10.3 安全与可恢复性

- Manifest 校验每个文件 SHA-256。
- 拒绝不安全相对路径。
- 拒绝符号链接父目录逃逸。
- 原文件先进入带时间戳的 `biomedical-runtime-backups/`。
- 使用临时文件和原子 rename。
- 已是相同版本时幂等，不重复覆盖。
- `.env` 合并保留用户已有配置，不写入任何模型 API Key。

---

## 11. 本地开发环境

### 11.1 推荐环境

- macOS Apple Silicon
- Node.js 与 npm，使用仓库根目录 lockfile
- Python 3.11
- 仓库 `.venv`
- Xcode Command Line Tools
- Electron Builder
- 可选：公司 Developer ID Application 证书

### 11.2 安装依赖

在仓库根目录执行：

```bash
npm install
python3 -m venv .venv
.venv/bin/python -m pip install -e '.[all]'
```

如果已经有锁定环境，优先复用，不要在 `apps/desktop` 单独生成第二份 `node_modules`。

### 11.3 开发启动

```bash
npm --prefix apps/desktop run dev
```

如需独立启动 Gateway，按 Hermes 上游文档配置模型后运行：

```bash
.venv/bin/python -m hermes_cli.main gateway
```

开发时确认：

- `HERMES_HOME` 指向测试目录，避免污染真实用户数据
- `GNT_PIPELINE_URL` 指向测试或内部环境
- 测试 VCF 不包含真实患者信息

---

## 12. macOS 构建、签名和安装包

### 12.1 类型检查与生产构建

```bash
npm --prefix apps/desktop run typecheck
npm --prefix apps/desktop run build
```

### 12.2 构建 Apple Silicon 应用

```bash
CSC_IDENTITY_AUTO_DISCOVERY=false \
  npm --prefix apps/desktop run builder -- --dir --mac --arm64
```

产物：

```text
apps/desktop/release/mac-arm64/Hermes Research.app
```

### 12.3 内部测试签名

```bash
codesign --force --deep --sign - \
  --entitlements apps/desktop/electron/entitlements.mac.plist \
  "apps/desktop/release/mac-arm64/Hermes Research.app"

codesign --verify --deep --strict --verbose=2 \
  "apps/desktop/release/mac-arm64/Hermes Research.app"
```

这是 ad-hoc 签名，适合内部测试，不是公司正式分发签名。

### 12.4 正式公司分发

正式分发应：

1. 使用公司 `Developer ID Application` 签名。
2. 生成 DMG。
3. 使用 Apple Notary Service 公证。
4. `stapler` 写入公证票据。
5. 在一台没有开发环境的干净 Mac 上安装验收。

### 12.5 安装验证

```bash
/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' \
  "/Applications/Hermes Research.app/Contents/Info.plist"

codesign --verify --deep --strict --verbose=2 \
  "/Applications/Hermes Research.app"
```

安装新版前正常退出 Hermes。不要删除 `~/.hermes`，否则会丢失会话、模型配置、插件状态和任务数据库。

---

## 13. 测试基线

### 13.1 Desktop

```bash
npm --prefix apps/desktop run typecheck

cd apps/desktop
npx vitest run --project ui \
  src/components/assistant-ui/tool/gnt-pipeline.test.tsx \
  src/components/assistant-ui/tool/gnt-knowledge-graph.test.tsx
```

### 13.2 Gateway

```bash
.venv/bin/python -m pytest -q tests/test_tui_gateway_server.py \
  -k 'gnt_pipeline or gnt_completion_monitor or persist_gnt_tool_exchange'
```

### 13.3 GNT Plugin

```bash
PYTHONPATH="$PWD/theme-kit/plugins/gnt-pipeline" \
  .venv/bin/python -m pytest -q --import-mode=importlib \
  theme-kit/plugins/gnt-pipeline/tests
```

### 13.4 Canvas

```bash
npm --workspace @hermes/canvas test
```

### 13.5 Runtime 安装验证

使用隔离的临时 Hermes Home：

```bash
npx tsx apps/desktop/scripts/verify-biomedical-runtime.ts \
  "apps/desktop/build/biomedical-runtime" \
  "$HOME/.hermes/hermes-agent" \
  "/private/tmp/hermes-runtime-verification"
```

### 13.6 每次发布必须人工验收

- 新会话首页
- 普通聊天
- 文件上传与右侧预览
- Markdown 文件 Tab 切换
- 仅病例模式
- 单样本 VCF
- Trio 三人一一对应
- 任务运行中刷新应用
- 任务完成后只出现一张结果卡
- 动态知识图
- Canvas 打开/关闭/重新打开
- 设置页
- 浅色/深色
- 关闭右侧栏后的 Composer 自适应

---

## 14. 服务器与 Dashboard 部署

### 14.1 GNT Plugin

解压 `gnt-pipeline-0.2.1.zip` 后：

```bash
python3 scripts/install_plugin.py \
  --hermes-home /path/to/hermes-data \
  --pipeline-url http://10.49.35.235:9809 \
  --force \
  --enable
```

API Key 单独写入受保护环境：

```bash
GNT_PIPELINE_API_KEY=...
```

不要把 Key 写进 Plugin ZIP、Dockerfile、前端 JavaScript 或 Git。

### 14.2 Canvas Plugin

```bash
python3 scripts/install_plugin.py \
  --hermes-home /path/to/hermes-data \
  --force \
  --enable
```

服务器需提供 Node.js 和 Hermes 锁定依赖，以调用同一受限 Canvas Compiler。无需 Electron 窗口。

### 14.3 Dashboard 接入

Dashboard 应通过 Agent API 的 Plugin REST 调用，不直接访问 Desktop SQLite：

```text
Browser → Dashboard Backend/Auth → Hermes Agent API → Plugin → Pipeline
```

建议增加：

- 用户与任务租户隔离
- 任务所有权检查
- VCF 对象存储生命周期
- 审计日志
- 服务端认证
- 限流与配额
- 患者数据脱敏与保留策略

---

## 15. 配置、密钥与隐私

### 15.1 安装包中可以包含

- Pipeline 默认 URL
- 主题色与品牌资产
- Plugin 源码
- Request/Result Schema
- 编译器与前端资源

### 15.2 安装包中禁止包含

- DeepSeek/OpenAI/OpenRouter API Key
- GNT Pipeline API Key
- Cookie、Token、OAuth 凭据
- `.env`
- `~/.hermes/config.yaml`
- `~/.hermes/state.db`
- `~/.hermes/gnt-pipeline/tasks.db`
- 患者 VCF、病例文本或导出结果
- Canvas 缓存中的真实患者数据

### 15.3 发布前扫描

至少执行：

```bash
rg -n --hidden \
  '(sk-[A-Za-z0-9_-]{16,}|api[_-]?key\\s*=|authorization:\\s*bearer|BEGIN .*PRIVATE KEY)' \
  <staging-directory>
```

扫描结果必须人工判断；示例代码中的占位符可以保留，真实密钥必须阻止发布。

---

## 16. 常见问题

### 16.1 打开的是原始 Hermes

检查：

```bash
mdfind "kMDItemCFBundleIdentifier == 'com.hermesresearch.desktop.internal'"
```

定制版：

```text
/Applications/Hermes Research.app
Bundle ID: com.hermesresearch.desktop.internal
```

原始安装器/应用可能使用 `com.nousresearch.hermes.setup` 或其他名称。

### 16.2 界面仍是原始主题

- 设置 → Appearance → Biomedical Research
- 检查 Profile 是否保存了其他主题
- 检查 `styles.css` 是否进入 Vite 构建产物
- 检查 `DEFAULT_SKIN_NAME`

### 16.3 Gateway Offline

- 检查 `~/.hermes/hermes-agent`
- 检查 Python venv
- 检查模型配置
- 查看 Desktop Logs/Terminal
- 确认 Biomedical Runtime marker 与 manifest 版本一致

### 16.4 文件上传后提示不存在

- 确认附件已被 Hermes 暂存到当前会话工作区
- Plugin 只能使用 `@file:` 工作区引用
- 不要把 Finder 临时路径直接发给 Agent
- 检查路径引号和包含空格的文件名

### 16.5 MedReason 缺少 `langchain_openai`

这是 9809 服务端环境问题。使用服务真正运行的 Python：

```bash
"$SERVER_PYTHON" -m pip install -r requirements-medreason.in
"$SERVER_PYTHON" medreason_preflight.py
```

重启后再次 preflight。不要在 Desktop venv 中安装后就认为服务器已修复。

### 16.6 结果卡重复

同一 `tool_call_id` 只能创建一次 Transcript 工具卡。终态通过持久化结果和现有卡片轮询更新，不能在消息封口后再次发 `tool.complete`。

### 16.7 Canvas 打不开

- 查看 Canvas Tool Card 的编译错误行列
- 检查只导入 `@hermes/canvas`
- 检查文件位于 `.hermes/canvases/`
- 检查 CSP、预览缓存和 Host Bundle
- 不要用普通浏览器直接打开 `.canvas.tsx`

---

## 17. 发布 SOP

1. 确认版本号和变更日志。
2. 确认工作树中没有无关改动。
3. 运行全部类型检查和专项测试。
4. 重新构建两个 Plugin ZIP。
5. 重新生成 Biomedical Runtime。
6. 构建 macOS `.app`。
7. 签名并严格验证。
8. 生成 DMG。
9. `hdiutil verify`。
10. 在干净机器安装。
11. 检查首次启动运行时安装。
12. 执行普通聊天、文件预览、GNT 和 Canvas 验收。
13. 扫描安装包和源码交付包中的密钥与患者数据。
14. 生成 SHA-256 清单。
15. 把 DMG、Plugin、源码快照、手册和校验文件放进同一个交付目录。

---

## 18. 后续建议

### P0：工程化

- 把当前定制工作树整理为公司 Git 主分支和可审查提交。
- 为每次内部发布生成 Changelog。
- 建立 CI：typecheck、Vitest、Pytest、Plugin package、macOS build。
- 使用公司 Developer ID 签名与公证。

### P1：业务稳定性

- 修复并锁定 9809 MedReason 依赖。
- 部署模块级 retry endpoint。
- 为 Pipeline 增加健康状态中的模块依赖检查。
- 为大型 VCF 增加上传进度和取消能力。
- 建立真实但脱敏的端到端测试样本。

### P2：Dashboard

- 部署 Hermes Agent API 与 Plugin。
- 实现登录、租户和任务所有权。
- 把 GNT 结果卡抽象成共享 Design Token 与数据 ViewModel。
- Dashboard React 组件可重写，Contract 与 Plugin 不重写。

### P3：通用业务扩展

新增公司业务模式时复用同一模式：

```text
Composer Mode
→ Versioned Contract
→ Deterministic Plugin/Adapter
→ Durable Task
→ Specialized Tool Component
→ Optional Canvas
→ Concise Agent Interpretation
```

不要为每个业务在 Gateway 中硬编码 HTTP 请求；Gateway 只负责通用的业务直通、事件和持久化。

---

## 19. 交付验收清单

- [ ] DMG 可以安装并启动
- [ ] 应用显示 Hermes Research 品牌和基因图标
- [ ] 默认 Biomedical Research 主题生效
- [ ] 不需要 `/Users/a8/Desktop/fable5/web`
- [ ] 不需要本地启动 GNT Web 服务
- [ ] 可以连接配置的远程 Pipeline
- [ ] 安装包中不存在个人 API Key
- [ ] 普通聊天可用
- [ ] 文件预览可用
- [ ] Canvas 可用
- [ ] 单样本 VCF 校验正确
- [ ] Trio 三个 VCF 一一对应
- [ ] 刷新后结果卡仍可恢复
- [ ] 一个任务只显示一张 GNT 结果卡
- [ ] `partial_success` 不丢失候选变异和知识图
- [ ] 服务端依赖错误不会被解释为患者/VCF 错误
- [ ] 源码快照可在新目录解压
- [ ] 文档、Plugin 和 SHA-256 清单齐全

---

## 20. 关键入口速查

```text
主题颜色              apps/desktop/src/themes/presets.ts
主题布局              apps/desktop/src/styles.css
首页                  apps/desktop/src/components/chat/intro.tsx
侧栏品牌              apps/desktop/src/app/chat/sidebar/index.tsx
Composer              apps/desktop/src/app/chat/composer/index.tsx
GNT 前端契约          apps/desktop/src/lib/gnt-pipeline.ts
GNT 结果卡            apps/desktop/src/components/assistant-ui/tool/gnt-pipeline.tsx
动态知识图            apps/desktop/src/components/assistant-ui/tool/gnt-knowledge-graph.tsx
Tool 组件路由         apps/desktop/src/components/assistant-ui/thread/message-parts.tsx
Gateway GNT 直通      tui_gateway/server.py
GNT Plugin            theme-kit/plugins/gnt-pipeline/
GeneT Skill           skills/research/genet/（name: GeneT，/genet）
Canvas Plugin         theme-kit/plugins/canvas-artifact/
Canvas 组件库         apps/canvas/
Canvas Skill          skills/creative/canvas/
内置运行时构建        apps/desktop/scripts/build-biomedical-runtime.mjs
内置运行时安装        apps/desktop/electron/biomedical-runtime.ts
Electron 打包配置     apps/desktop/package.json
主题安装器            theme-kit/install.sh
主题主补丁            theme-kit/patches/biomedical-research.patch
9809 服务补丁         theme-kit/server-patches/gnt-pipeline-medreason/
```

---

## 21. 许可证与声明

- Hermes Agent：MIT，见仓库 `LICENSE`
- Hermes Canvas 上游与 Fork 来源：见 `apps/canvas/LICENSE` 和 `apps/canvas/UPSTREAM.md`
- 内部业务代码、品牌资源和 GNT 适配器的使用范围应以公司代码仓库策略为准
- 罕见病分析、候选变异、知识图、MedReason/BioReason 输出仅供科研用途
- 患者处置和临床结论必须由具备资质的专业人员独立复核

