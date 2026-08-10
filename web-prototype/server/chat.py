"""对接 GeneT Research：会话管理 + AIAgent 对话。"""

from __future__ import annotations

import threading
import uuid
from pathlib import Path
from typing import Any, Callable

from .profiles_sync import profile_home_scope

_chat_lock = threading.Lock()


def _session_db():
    from hermes_state import SessionDB

    return SessionDB()


def list_sessions(profile_name: str, *, limit: int = 40) -> list[dict[str, Any]]:
    with profile_home_scope(profile_name):
        db = _session_db()
        try:
            rows = db.list_sessions_rich(
                source="genet-web",
                limit=limit,
                order_by_last_active=True,
                compact_rows=True,
            )
        except TypeError:
            rows = db.list_sessions_rich(limit=limit)
            rows = [r for r in rows if r.get("source") in (None, "genet-web", "cli")]
        out = []
        for r in rows:
            out.append(
                {
                    "id": r.get("id"),
                    "title": r.get("title") or r.get("preview") or "新会话",
                    "preview": r.get("preview") or "",
                    "model": r.get("model"),
                    "message_count": r.get("message_count") or 0,
                    "last_active": r.get("last_active") or r.get("started_at"),
                    "source": r.get("source"),
                }
            )
        return out


def create_session(profile_name: str, *, title: str = "新会话") -> dict[str, Any]:
    sid = f"gw-{uuid.uuid4().hex[:16]}"
    with profile_home_scope(profile_name):
        db = _session_db()
        db.create_session(
            sid,
            source="genet-web",
            title=title or "新会话",
        )
    return {"id": sid, "title": title or "新会话"}


def delete_session(profile_name: str, session_id: str) -> None:
    with profile_home_scope(profile_name):
        db = _session_db()
        db.delete_session(session_id)


def get_messages(profile_name: str, session_id: str) -> list[dict[str, Any]]:
    with profile_home_scope(profile_name):
        db = _session_db()
        msgs = db.get_messages_as_conversation(session_id, repair_alternation=True)
        # 只返回对前端有用的字段
        out = []
        for m in msgs:
            role = m.get("role")
            if role not in ("user", "assistant", "system"):
                continue
            content = m.get("content")
            if isinstance(content, list):
                # multimodal → 拼文本
                parts = []
                for p in content:
                    if isinstance(p, dict) and p.get("type") == "text":
                        parts.append(str(p.get("text") or ""))
                    elif isinstance(p, str):
                        parts.append(p)
                content = "\n".join(parts)
            out.append({"role": role, "content": str(content or "")})
        return out


def rename_session(profile_name: str, session_id: str, title: str) -> None:
    with profile_home_scope(profile_name):
        db = _session_db()
        # SessionDB 可能有 update title 的方法；没有则忽略
        updater = getattr(db, "update_session_title", None) or getattr(db, "set_title", None)
        if callable(updater):
            updater(session_id, title)
            return
        # 兜底：直接 SQL（若 API 存在）
        if hasattr(db, "_conn"):
            try:
                db._conn.execute(
                    "UPDATE sessions SET title = ? WHERE id = ?",
                    (title, session_id),
                )
                db._conn.commit()
            except Exception:
                pass


def build_prompt_with_files(text: str, agent_paths: list[str]) -> str:
    text = (text or "").strip()
    paths = [p for p in agent_paths if p]
    if not paths:
        return text
    refs = "\n".join(f"- `{p}`" for p in paths)
    preamble = (
        "用户在本轮引用了以下文件（路径位于当前 GeneT profile workspace，"
        "可用 read_file / 相关工具读取）：\n"
        f"{refs}\n\n"
    )
    return preamble + (text or "请根据上述文件进行分析。")


def run_chat_turn(
    *,
    profile_name: str,
    session_id: str,
    user_text: str,
    file_agent_paths: list[str] | None = None,
    on_status: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    """在指定 profile 下跑一轮 GeneT / Hermes Agent 对话。

    使用进程锁避免多用户并发改写 HERMES_HOME 环境变量互相干扰。
    （原型够用；生产应改为每连接独立进程/worker。）
    """
    prompt = build_prompt_with_files(user_text, file_agent_paths or [])
    if not prompt.strip():
        raise ValueError("消息不能为空")

    def _status(msg: str) -> None:
        if on_status:
            on_status(msg)

    with _chat_lock:
        with profile_home_scope(profile_name) as home:
            _status(f"使用 profile: {profile_name} ({home})")
            from run_agent import AIAgent
            from hermes_state import SessionDB

            db = SessionDB()
            history = db.get_messages_as_conversation(
                session_id, repair_alternation=True
            )
            # 过滤 system（由 agent 自己建）
            history = [m for m in history if m.get("role") in ("user", "assistant", "tool")]

            _status("正在调用 GeneT Research Agent…")
            agent = AIAgent(
                session_id=session_id,
                session_db=db,
                quiet_mode=True,
                platform="genet-web",
                skip_memory=False,
            )
            result = agent.run_conversation(
                prompt,
                conversation_history=history if history else None,
            )

            if isinstance(result, dict):
                final = (
                    result.get("final_response")
                    or result.get("response")
                    or result.get("content")
                    or ""
                )
            else:
                final = str(result or "")

            return {
                "session_id": session_id,
                "reply": final,
                "profile": profile_name,
                "hermes_home": str(home),
            }
