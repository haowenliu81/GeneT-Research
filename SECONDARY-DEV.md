# Hermes Research（二次开发副本）

从交接工程拷贝而来，面向 **Desktop / Agent / GeneT Skill / gnt-pipeline Plugin** 二次开发。

## 路径

- 桌面端工程：`/Users/bovin/Projects/hermes-research`
- 内网完整 Desktop Web（旧拆分）：`/Users/bovin/Projects/hermes-research-web`（可选）
- **GeneT Web 原型（本仓库）**：[`web-prototype/`](web-prototype/README.md)

## Web 原型（推荐从此开始对接 GeneT）

`web-prototype/`：用户 ↔ GeneT Profile 同生命周期、会话对话、按用户隔离文件，本地 JSON 存储。

```bash
cd /Users/bovin/Projects/hermes-research
source .venv/bin/activate
pip install -r web-prototype/requirements.txt
python web-prototype/run.py --port 8088
```

## 仍保留的核心

- Desktop：`apps/desktop/`
- GeneT Skill：`skills/research/genet/`
- GNT Plugin：`theme-kit/plugins/gnt-pipeline/`
- Gateway：`tui_gateway/`
- 交接文档：`docs/handoff/`
