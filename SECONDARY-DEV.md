# Hermes Research（二次开发副本）

从交接工程拷贝而来，面向 **Desktop / Agent / GeneT Skill / gnt-pipeline Plugin** 二次开发。

## 相对原工程刻意去掉的内容

本机/内网 **浏览器 Web 服务**相关代码已排除，避免与桌面端开发路径混淆：

- `deploy/linux-intranet/`
- `hermes_cli/research_web.py`（`hermes research-web`）
- `hermes_cli/desktop_web_dist/`
- `apps/desktop/scripts/build-web.mjs`
- `apps/desktop/src/lib/web-bridge.ts`
- 以及上述能力在 `hermes_cli/main.py` / `apps/desktop` 中的接线

未拷贝体积较大的构建产物与依赖：`node_modules/`、`.venv/`、`apps/desktop/release/`、`apps/desktop/dist/` 等。

## 仍保留的核心

- Desktop：`apps/desktop/`（含 GeneT Skill 按钮）
- GeneT Skill：`skills/research/genet/`
- GNT Plugin：`theme-kit/plugins/gnt-pipeline/`
- Gateway：`tui_gateway/`
- 交接文档：`docs/handoff/`

## 快速开始

```bash
cd /Users/bovin/Projects/hermes-research
npm ci   # 或按交接文档安装
# Desktop 开发见 docs/handoff/Hermes-Research-Developer-Handoff.md
```

原含 Web 服务的完整工程仍在：

`/Users/bovin/Downloads/Hermes-Research-Handoff-0.17.0-internal.6-20260730/hermes-agent-codex-theme`
