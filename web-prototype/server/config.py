"""GeneT Research Web 原型 — 配置。"""

from __future__ import annotations

from pathlib import Path

# web-prototype/ 根目录
PROTOTYPE_ROOT = Path(__file__).resolve().parent.parent

# 本地文件存储（无数据库）
DATA_DIR = Path(__file__).resolve().parent.parent / "data"
USERS_FILE = DATA_DIR / "users.json"
SESSIONS_META_FILE = DATA_DIR / "sessions_meta.json"  # 可选：原型侧会话标题缓存
FILES_ROOT = DATA_DIR / "files"
SECRET_FILE = DATA_DIR / "secret.key"

# GeneT profile 命名前缀（须匹配 ^[a-z0-9][a-z0-9_-]{0,63}$）
PROFILE_PREFIX = "gw_"

# Cookie / 会话
COOKIE_NAME = "genet_web_session"
SESSION_TTL_SECONDS = 60 * 60 * 24 * 7

# 上传限制
MAX_UPLOAD_BYTES = 50 * 1024 * 1024

# 默认克隆源：用 default 的 config/.env，让新用户继承模型配置
CLONE_FROM_DEFAULT = True


def ensure_data_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    FILES_ROOT.mkdir(parents=True, exist_ok=True)
    if not USERS_FILE.exists():
        USERS_FILE.write_text('{"users":[]}\n', encoding="utf-8")
