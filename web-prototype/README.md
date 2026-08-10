# GeneT Research Web 原型

基于 `hermes-research` 的轻量 Web 原型：对接 GeneT Research（Hermes）的 **Profile / 会话 / Agent 对话**，用户与文件用**本地 JSON/目录**管理，无独立数据库。

路径：`/Users/bovin/Projects/hermes-research/web-prototype`

## 能力对照

| 需求 | 实现 |
|---|---|
| 对话 + 会话管理 | `SessionDB`（每用户 profile 的 `state.db`）+ `AIAgent.run_conversation` |
| 用户 CRUD | `data/users.json`；注册/创建时 `hermes_cli.profiles.create_profile` |
| Profile 隔离 | 用户 `profile_name = gw_<username>`，与用户同生命周期删除 |
| 文件上传下载与对话引用 | `data/files/<user>/` + 镜像到 `~/.hermes/profiles/gw_*/workspace/uploads/` |
| 无数据库中间件 | 用户/会话 cookie 均为本地 JSON 文件 |

## 启动

先保证本机已能跑 GeneT / Hermes（`~/.hermes/config.yaml` 配好模型），再：

```bash
cd /Users/bovin/Projects/hermes-research
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[all]"
pip install -r web-prototype/requirements.txt

python web-prototype/run.py --host 127.0.0.1 --port 8088
```

浏览器打开：http://127.0.0.1:8088/

首次**注册**的用户自动成为 `admin`，并 clone default profile 的 `config.yaml` / `.env`（继承模型配置）。

## 目录

```
web-prototype/
  run.py                 # 入口
  requirements.txt
  server/
    app.py               # FastAPI 路由
    users.py             # 用户 JSON CRUD
    auth.py              # Cookie 会话（文件）
    profiles_sync.py     # GeneT profile 同步
    files.py             # 用户隔离文件
    chat.py              # 会话 + Agent
  static/                # 单页前端
  data/                  # 运行时数据（gitignore）
```

## API 摘要

- `POST /api/auth/register|login|logout` · `GET /api/auth/me`
- `GET/POST/PATCH/DELETE /api/users`（删用户同步删 profile）
- `GET/POST/DELETE /api/sessions` · `GET .../messages`
- `GET/POST/DELETE /api/files` · 下载
- `POST /api/chat` · `WS /api/ws/chat`

## 注意（原型边界）

- 对话在进程内串行（锁），避免多用户同时改 `HERMES_HOME`；并发生产应改为每用户独立 worker。
- 流式输出未做细粒度 token 推送，HTTP `/api/chat` 返回完整回复。
- 默认 profile 需已配置可用模型，新用户才能正常对话。
