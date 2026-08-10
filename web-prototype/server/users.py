"""本地 JSON 用户存储（无数据库）。"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import USERS_FILE, ensure_data_dirs

_lock = threading.RLock()
_USERNAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{1,31}$")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    salt = salt or os.urandom(16).hex()
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000
    ).hex()
    return digest, salt


def verify_password(password: str, password_hash: str, salt: str) -> bool:
    digest, _ = _hash_password(password, salt=salt)
    return hmac.compare_digest(digest, password_hash)


def validate_username(username: str) -> str:
    name = (username or "").strip()
    if not _USERNAME_RE.match(name):
        raise ValueError(
            "用户名须为 2–32 位字母数字，可含 _-，且以字母或数字开头"
        )
    return name.lower()


def _read() -> dict[str, Any]:
    ensure_data_dirs()
    raw = USERS_FILE.read_text(encoding="utf-8")
    data = json.loads(raw or '{"users":[]}')
    if not isinstance(data.get("users"), list):
        data["users"] = []
    return data


def _write(data: dict[str, Any]) -> None:
    ensure_data_dirs()
    tmp = USERS_FILE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, USERS_FILE)


def list_users(*, include_secrets: bool = False) -> list[dict[str, Any]]:
    with _lock:
        users = []
        for u in _read()["users"]:
            row = dict(u)
            if not include_secrets:
                row.pop("password_hash", None)
                row.pop("salt", None)
            users.append(row)
        return users


def get_user_by_id(user_id: str) -> dict[str, Any] | None:
    with _lock:
        for u in _read()["users"]:
            if u.get("id") == user_id:
                return dict(u)
    return None


def get_user_by_username(username: str) -> dict[str, Any] | None:
    name = (username or "").strip().lower()
    with _lock:
        for u in _read()["users"]:
            if u.get("username") == name:
                return dict(u)
    return None


def create_user(
    *,
    username: str,
    password: str,
    display_name: str = "",
    role: str = "user",
    profile_name: str,
) -> dict[str, Any]:
    name = validate_username(username)
    if len(password or "") < 6:
        raise ValueError("密码至少 6 位")
    if role not in ("user", "admin"):
        raise ValueError("role 只能是 user 或 admin")

    with _lock:
        data = _read()
        if any(u.get("username") == name for u in data["users"]):
            raise FileExistsError(f"用户已存在: {name}")
        if any(u.get("profile_name") == profile_name for u in data["users"]):
            raise FileExistsError(f"profile 已被占用: {profile_name}")

        digest, salt = _hash_password(password)
        user = {
            "id": str(uuid.uuid4()),
            "username": name,
            "display_name": (display_name or name).strip(),
            "role": role,
            "profile_name": profile_name,
            "password_hash": digest,
            "salt": salt,
            "created_at": _now(),
            "updated_at": _now(),
        }
        data["users"].append(user)
        _write(data)
        out = dict(user)
        out.pop("password_hash", None)
        out.pop("salt", None)
        return out


def update_user(
    user_id: str,
    *,
    display_name: str | None = None,
    password: str | None = None,
    role: str | None = None,
) -> dict[str, Any]:
    with _lock:
        data = _read()
        for u in data["users"]:
            if u.get("id") != user_id:
                continue
            if display_name is not None:
                u["display_name"] = display_name.strip() or u["username"]
            if role is not None:
                if role not in ("user", "admin"):
                    raise ValueError("role 只能是 user 或 admin")
                u["role"] = role
            if password is not None:
                if len(password) < 6:
                    raise ValueError("密码至少 6 位")
                digest, salt = _hash_password(password)
                u["password_hash"] = digest
                u["salt"] = salt
            u["updated_at"] = _now()
            _write(data)
            out = dict(u)
            out.pop("password_hash", None)
            out.pop("salt", None)
            return out
    raise FileNotFoundError(f"用户不存在: {user_id}")


def delete_user(user_id: str) -> dict[str, Any]:
    with _lock:
        data = _read()
        for i, u in enumerate(data["users"]):
            if u.get("id") == user_id:
                removed = data["users"].pop(i)
                _write(data)
                out = dict(removed)
                out.pop("password_hash", None)
                out.pop("salt", None)
                return out
    raise FileNotFoundError(f"用户不存在: {user_id}")


def users_file_path() -> Path:
    return USERS_FILE
