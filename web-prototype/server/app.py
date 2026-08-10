"""GeneT Research Web 原型 — FastAPI 应用。"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Optional

from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Request,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

# 保证可从仓库根导入 hermes / run_agent
_REPO_ROOT = Path(__file__).resolve().parents[2]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from . import auth, chat, files, profiles_sync, users
from .config import COOKIE_NAME, PROTOTYPE_ROOT, ensure_data_dirs

ensure_data_dirs()

app = FastAPI(title="GeneT Research Web Prototype", version="0.1.0")
STATIC_DIR = PROTOTYPE_ROOT / "static"


# ── Auth helpers ─────────────────────────────────────────────────────────────


def _current_user(request: Request) -> dict[str, Any]:
    token = request.cookies.get(COOKIE_NAME)
    user_id = auth.resolve_session(token)
    if not user_id:
        raise HTTPException(status_code=401, detail="未登录")
    user = users.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=401, detail="会话无效")
    user.pop("password_hash", None)
    user.pop("salt", None)
    return user


def _optional_user(request: Request) -> dict[str, Any] | None:
    try:
        return _current_user(request)
    except HTTPException:
        return None


def _require_admin(user: dict[str, Any] = Depends(_current_user)) -> dict[str, Any]:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    return user


# ── Models ───────────────────────────────────────────────────────────────────


class RegisterBody(BaseModel):
    username: str
    password: str
    display_name: str = ""


class LoginBody(BaseModel):
    username: str
    password: str


class UserUpdateBody(BaseModel):
    display_name: Optional[str] = None
    password: Optional[str] = None
    role: Optional[str] = None


class SessionCreateBody(BaseModel):
    title: str = "新会话"


class SessionRenameBody(BaseModel):
    title: str = Field(min_length=1)


class ChatHttpBody(BaseModel):
    session_id: str
    message: str
    file_ids: list[str] = Field(default_factory=list)


# ── Auth / users ─────────────────────────────────────────────────────────────


@app.post("/api/auth/register")
def register(body: RegisterBody, response: Response):
    try:
        profile_name, _ = profiles_sync.create_user_profile(body.username)
    except FileExistsError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"创建 GeneT profile 失败: {e}")

    try:
        # 首个用户自动成为 admin
        role = "admin" if not users.list_users() else "user"
        user = users.create_user(
            username=body.username,
            password=body.password,
            display_name=body.display_name,
            role=role,
            profile_name=profile_name,
        )
    except Exception as e:
        # 回滚 profile
        try:
            profiles_sync.delete_user_profile(profile_name)
        except Exception:
            pass
        if isinstance(e, FileExistsError):
            raise HTTPException(status_code=409, detail=str(e))
        if isinstance(e, ValueError):
            raise HTTPException(status_code=400, detail=str(e))
        raise HTTPException(status_code=500, detail=str(e))

    files.user_files_dir(user["username"])
    token = auth.create_session(user["id"])
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        samesite="lax",
        max_age=60 * 60 * 24 * 7,
    )
    return {"user": user}


@app.post("/api/auth/login")
def login(body: LoginBody, response: Response):
    row = users.get_user_by_username(body.username)
    if not row or not users.verify_password(
        body.password, row["password_hash"], row["salt"]
    ):
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    token = auth.create_session(row["id"])
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        samesite="lax",
        max_age=60 * 60 * 24 * 7,
    )
    out = {k: v for k, v in row.items() if k not in ("password_hash", "salt")}
    return {"user": out}


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    auth.destroy_session(request.cookies.get(COOKIE_NAME))
    response.delete_cookie(COOKIE_NAME)
    return {"ok": True}


@app.get("/api/auth/me")
def me(user: dict[str, Any] = Depends(_current_user)):
    return {"user": user}


@app.get("/api/users")
def api_list_users(_: dict[str, Any] = Depends(_require_admin)):
    return {"users": users.list_users()}


@app.post("/api/users")
def api_create_user(body: RegisterBody, _: dict[str, Any] = Depends(_require_admin)):
    try:
        profile_name, _ = profiles_sync.create_user_profile(body.username)
        user = users.create_user(
            username=body.username,
            password=body.password,
            display_name=body.display_name,
            role="user",
            profile_name=profile_name,
        )
        files.user_files_dir(user["username"])
        return {"user": user}
    except FileExistsError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.patch("/api/users/{user_id}")
def api_update_user(
    user_id: str,
    body: UserUpdateBody,
    actor: dict[str, Any] = Depends(_current_user),
):
    if actor.get("role") != "admin" and actor.get("id") != user_id:
        raise HTTPException(status_code=403, detail="无权修改该用户")
    if body.role is not None and actor.get("role") != "admin":
        raise HTTPException(status_code=403, detail="无权改角色")
    try:
        user = users.update_user(
            user_id,
            display_name=body.display_name,
            password=body.password,
            role=body.role if actor.get("role") == "admin" else None,
        )
        return {"user": user}
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="用户不存在")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.delete("/api/users/{user_id}")
def api_delete_user(user_id: str, _: dict[str, Any] = Depends(_require_admin)):
    try:
        removed = users.delete_user(user_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="用户不存在")

    # 同生命周期：删 GeneT profile + 本地文件
    try:
        profiles_sync.delete_user_profile(removed["profile_name"])
    except Exception as e:
        # 用户记录已删，profile 失败时仍返回警告
        return {"user": removed, "warning": f"profile 删除失败: {e}"}
    files.wipe_user_files(removed["username"])
    return {"user": removed}


# ── Sessions ─────────────────────────────────────────────────────────────────


@app.get("/api/sessions")
def api_list_sessions(user: dict[str, Any] = Depends(_current_user)):
    try:
        return {"sessions": chat.list_sessions(user["profile_name"])}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/sessions")
def api_create_session(
    body: SessionCreateBody, user: dict[str, Any] = Depends(_current_user)
):
    try:
        return {"session": chat.create_session(user["profile_name"], title=body.title)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/api/sessions/{session_id}")
def api_delete_session(session_id: str, user: dict[str, Any] = Depends(_current_user)):
    try:
        chat.delete_session(user["profile_name"], session_id)
        return {"ok": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.patch("/api/sessions/{session_id}")
def api_rename_session(
    session_id: str,
    body: SessionRenameBody,
    user: dict[str, Any] = Depends(_current_user),
):
    chat.rename_session(user["profile_name"], session_id, body.title)
    return {"ok": True}


@app.get("/api/sessions/{session_id}/messages")
def api_session_messages(session_id: str, user: dict[str, Any] = Depends(_current_user)):
    try:
        return {"messages": chat.get_messages(user["profile_name"], session_id)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── Files ────────────────────────────────────────────────────────────────────


@app.get("/api/files")
def api_list_files(user: dict[str, Any] = Depends(_current_user)):
    return {"files": files.list_files(user["username"])}


@app.post("/api/files/upload")
async def api_upload(
    user: dict[str, Any] = Depends(_current_user),
    file: UploadFile = File(...),
):
    data = await file.read()
    try:
        meta = files.save_upload(
            username=user["username"],
            profile_name=user["profile_name"],
            filename=file.filename or "upload.bin",
            data=data,
        )
        return {"file": meta}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/files/{file_id}/download")
def api_download(file_id: str, user: dict[str, Any] = Depends(_current_user)):
    try:
        path = files.resolve_file(user["username"], file_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="文件不存在")
    except PermissionError:
        raise HTTPException(status_code=400, detail="非法路径")
    return FileResponse(path, filename=path.name)


@app.delete("/api/files/{file_id}")
def api_delete_file(file_id: str, user: dict[str, Any] = Depends(_current_user)):
    try:
        files.delete_file(user["username"], user["profile_name"], file_id)
        return {"ok": True}
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="文件不存在")


# ── Chat (HTTP + WS) ─────────────────────────────────────────────────────────


@app.post("/api/chat")
def api_chat(body: ChatHttpBody, user: dict[str, Any] = Depends(_current_user)):
    agent_paths: list[str] = []
    for fid in body.file_ids:
        try:
            local = files.resolve_file(user["username"], fid)
            # 优先用 profile workspace 镜像路径
            mirrored = (
                files.profile_uploads_dir(user["profile_name"]) / local.name
            )
            agent_paths.append(str(mirrored if mirrored.is_file() else local))
        except Exception:
            continue
    try:
        result = chat.run_chat_turn(
            profile_name=user["profile_name"],
            session_id=body.session_id,
            user_text=body.message,
            file_agent_paths=agent_paths,
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.websocket("/api/ws/chat")
async def ws_chat(websocket: WebSocket):
    await websocket.accept()
    token = websocket.cookies.get(COOKIE_NAME)
    user_id = auth.resolve_session(token)
    if not user_id:
        await websocket.send_json({"type": "error", "detail": "未登录"})
        await websocket.close()
        return
    user = users.get_user_by_id(user_id)
    if not user:
        await websocket.send_json({"type": "error", "detail": "会话无效"})
        await websocket.close()
        return

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "detail": "无效 JSON"})
                continue

            if msg.get("type") != "chat":
                await websocket.send_json({"type": "error", "detail": "未知消息类型"})
                continue

            session_id = msg.get("session_id") or ""
            text = msg.get("message") or ""
            file_ids = msg.get("file_ids") or []
            if not session_id:
                await websocket.send_json({"type": "error", "detail": "缺少 session_id"})
                continue

            agent_paths: list[str] = []
            for fid in file_ids:
                try:
                    local = files.resolve_file(user["username"], fid)
                    mirrored = (
                        files.profile_uploads_dir(user["profile_name"]) / local.name
                    )
                    agent_paths.append(
                        str(mirrored if mirrored.is_file() else local)
                    )
                except Exception:
                    continue

            await websocket.send_json({"type": "status", "detail": "GeneT 处理中…"})

            try:
                # 阻塞调用放到线程，避免卡住事件循环
                import anyio

                def _run():
                    return chat.run_chat_turn(
                        profile_name=user["profile_name"],
                        session_id=session_id,
                        user_text=text,
                        file_agent_paths=agent_paths,
                    )

                result = await anyio.to_thread.run_sync(_run)
                await websocket.send_json({"type": "reply", **result})
            except Exception as e:
                await websocket.send_json({"type": "error", "detail": str(e)})
    except WebSocketDisconnect:
        return


# ── Static UI ────────────────────────────────────────────────────────────────


@app.get("/", response_class=HTMLResponse)
def index():
    index_path = STATIC_DIR / "index.html"
    return HTMLResponse(index_path.read_text(encoding="utf-8"))


if STATIC_DIR.is_dir():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
