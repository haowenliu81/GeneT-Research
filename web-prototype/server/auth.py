"""简易 Cookie 会话（本地文件 secret，无 Redis）。"""

from __future__ import annotations

import json
import os
import secrets
import threading
import time
from pathlib import Path
from typing import Any

from .config import DATA_DIR, SECRET_FILE, SESSION_TTL_SECONDS, ensure_data_dirs

_lock = threading.RLock()
_SESSIONS_FILE = DATA_DIR / "auth_sessions.json"


def _load_secret() -> str:
    ensure_data_dirs()
    if SECRET_FILE.exists():
        return SECRET_FILE.read_text(encoding="utf-8").strip()
    secret = secrets.token_urlsafe(32)
    SECRET_FILE.write_text(secret, encoding="utf-8")
    try:
        os.chmod(SECRET_FILE, 0o600)
    except OSError:
        pass
    return secret


APP_SECRET = _load_secret()


def _read_sessions() -> dict[str, Any]:
    ensure_data_dirs()
    if not _SESSIONS_FILE.exists():
        return {}
    try:
        return json.loads(_SESSIONS_FILE.read_text(encoding="utf-8") or "{}")
    except json.JSONDecodeError:
        return {}


def _write_sessions(data: dict[str, Any]) -> None:
    ensure_data_dirs()
    tmp = _SESSIONS_FILE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, _SESSIONS_FILE)


def create_session(user_id: str) -> str:
    token = secrets.token_urlsafe(24)
    with _lock:
        data = _read_sessions()
        now = time.time()
        # 清理过期
        data = {
            k: v
            for k, v in data.items()
            if isinstance(v, dict) and float(v.get("expires_at", 0)) > now
        }
        data[token] = {
            "user_id": user_id,
            "created_at": now,
            "expires_at": now + SESSION_TTL_SECONDS,
        }
        _write_sessions(data)
    return token


def resolve_session(token: str | None) -> str | None:
    if not token:
        return None
    with _lock:
        data = _read_sessions()
        row = data.get(token)
        if not row:
            return None
        if float(row.get("expires_at", 0)) < time.time():
            data.pop(token, None)
            _write_sessions(data)
            return None
        return str(row.get("user_id") or "") or None


def destroy_session(token: str | None) -> None:
    if not token:
        return
    with _lock:
        data = _read_sessions()
        if token in data:
            data.pop(token, None)
            _write_sessions(data)
