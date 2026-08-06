# Hermes Research（二次开发副本 — 桌面端）

从交接工程拷贝而来，面向 **Desktop / Agent / GeneT Skill / gnt-pipeline Plugin** 二次开发。

> **内网 Web 服务已拆到独立目录**：[`/Users/bovin/Projects/hermes-research-web`](/Users/bovin/Projects/hermes-research-web)  
> 本仓库不再包含 `research-web` / `web-bridge` / `deploy/linux-intranet`。

## 路径

- 桌面端：`/Users/bovin/Projects/hermes-research`
- Web 端：`/Users/bovin/Projects/hermes-research-web`

## 仍保留的核心

- Desktop：`apps/desktop/`（含 GeneT Skill 按钮）
- GeneT Skill：`skills/research/genet/`
- GNT Plugin：`theme-kit/plugins/gnt-pipeline/`
- Gateway：`tui_gateway/`
- 交接文档：`docs/handoff/`

## 快速开始（Desktop）

```bash
cd /Users/bovin/Projects/hermes-research
npm ci   # 或按交接文档安装
# 见 docs/handoff/Hermes-Research-Developer-Handoff.md
```
