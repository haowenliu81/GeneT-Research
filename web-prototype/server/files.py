"""按用户隔离的本地文件存储。"""

from __future__ import annotations

import os
import re
import shutil
import uuid
from pathlib import Path
from typing import Any

from .config import FILES_ROOT, MAX_UPLOAD_BYTES, ensure_data_dirs
from .profiles_sync import get_profile_dir

_SAFE_NAME = re.compile(r"[^a-zA-Z0-9._\- \u4e00-\u9fff]+")


def _safe_filename(name: str) -> str:
    base = Path(name or "file").name.strip() or "file"
    base = _SAFE_NAME.sub("_", base).strip("._") or "file"
    return base[:180]


def user_files_dir(username: str) -> Path:
    ensure_data_dirs()
    d = FILES_ROOT / username
    d.mkdir(parents=True, exist_ok=True)
    return d


def profile_uploads_dir(profile_name: str) -> Path:
    d = get_profile_dir(profile_name) / "workspace" / "uploads"
    d.mkdir(parents=True, exist_ok=True)
    return d


def list_files(username: str) -> list[dict[str, Any]]:
    root = user_files_dir(username)
    rows: list[dict[str, Any]] = []
    for p in sorted(root.iterdir(), key=lambda x: x.stat().st_mtime, reverse=True):
        if not p.is_file() or p.name.startswith("."):
            continue
        st = p.stat()
        rows.append(
            {
                "id": p.name,
                "name": p.name,
                "size": st.st_size,
                "mtime": st.st_mtime,
                "path": str(p),
            }
        )
    return rows


def save_upload(
    *,
    username: str,
    profile_name: str,
    filename: str,
    data: bytes,
) -> dict[str, Any]:
    if len(data) > MAX_UPLOAD_BYTES:
        raise ValueError(f"文件超过上限 {MAX_UPLOAD_BYTES} bytes")
    safe = _safe_filename(filename)
    # 避免重名覆盖：加短 uuid 前缀
    stored_name = f"{uuid.uuid4().hex[:8]}_{safe}"
    dest = user_files_dir(username) / stored_name
    dest.write_bytes(data)

    # 同步一份到该用户 GeneT profile workspace，便于对话引用与工具读写
    mirrored = profile_uploads_dir(profile_name) / stored_name
    try:
        shutil.copy2(dest, mirrored)
    except OSError:
        # profile 目录异常时仍保留原型侧文件
        mirrored = dest

    return {
        "id": stored_name,
        "name": stored_name,
        "original_name": safe,
        "size": len(data),
        "path": str(dest),
        "agent_path": str(mirrored),
    }


def resolve_file(username: str, file_id: str) -> Path:
    root = user_files_dir(username).resolve()
    target = (root / Path(file_id).name).resolve()
    if not str(target).startswith(str(root) + os.sep) and target != root:
        raise PermissionError("非法路径")
    if not target.is_file():
        raise FileNotFoundError(file_id)
    return target


def delete_file(username: str, profile_name: str, file_id: str) -> None:
    target = resolve_file(username, file_id)
    target.unlink(missing_ok=True)
    mirrored = profile_uploads_dir(profile_name) / Path(file_id).name
    mirrored.unlink(missing_ok=True)


def wipe_user_files(username: str) -> None:
    root = user_files_dir(username)
    if root.is_dir():
        shutil.rmtree(root, ignore_errors=True)
