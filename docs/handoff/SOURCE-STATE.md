# Hermes Research 源码状态

## 基线

- 上游仓库：`https://github.com/NousResearch/hermes-agent.git`
- 上游基线：`477c08b44766ace8b890faa72bf82ecbcf2b3ba8`
- 当前产品版本：`0.17.0-internal.6`
- Bundle ID：`com.hermesresearch.desktop.internal`
- Biomedical Runtime：`0.2.4`
- GNT Pipeline Plugin：`0.2.1`
- GeneT Skill：`1.1.0`（`skills/research/genet`，Capabilities 显示名 GeneT，斜杠 `/genet`）
- Canvas Artifact Plugin：`0.3.1`
- 快照日期：`2026-07-30`

## 快照性质

此源码包是当前定制工作区的文件快照，不包含原工作区的 `.git` 目录。它保留了主题、文件预览、Canvas、GNT、持久化任务、服务端补丁、测试和构建脚本，但排除了：

- `node_modules`、Python `.venv` 和缓存目录；
- Desktop `dist`、`build`、`release` 等可重新生成的构建输出；
- `.env`、密钥文件、用户数据库、会话、患者 VCF 和 Canvas 用户产物；
- 原工作区中的历史 DMG、ZIP 和临时文件。

`.env.example` 会保留，因为它只包含变量名与示例值。

## 推荐接手方式

```bash
unzip Hermes-Research-Source-0.17.0-internal.6-20260730.zip
cd hermes-agent-codex-theme

git init
git checkout -b company/hermes-research
git remote add upstream https://github.com/NousResearch/hermes-agent.git
git fetch upstream
git add .
git commit -m "chore: import Hermes Research internal.6 handoff snapshot"
```

提交快照后再开始功能开发，避免继续在无法审计的脏工作区上叠加修改。

## 推荐分支

- `upstream/main`：只跟踪 NousResearch 官方代码。
- `company/hermes-research`：公司长期集成分支。
- `feature/<name>`：主题、Canvas、GNT、Dashboard 等独立功能分支。
- `release/internal-x`：内部测试发行分支。

所有新能力应优先通过 Contract、Plugin/Adapter、持久化 Task 和专用 Tool Component 接入，避免直接修改 `app.asar`，也避免让 React 组件直接拼远程 Pipeline 请求。

## 首次构建

```bash
npm install
python3 -m venv .venv
.venv/bin/python -m pip install -e '.[all]'

npm --prefix apps/desktop run typecheck
npm --prefix apps/desktop run build
CSC_IDENTITY_AUTO_DISCOVERY=false npm --prefix apps/desktop run builder -- --dir --mac --arm64
```

完整的目录说明、主题继承、Web 能力迁移、服务器插件、测试矩阵和发布流程见 `Hermes-Research-Developer-Handoff.md`。
