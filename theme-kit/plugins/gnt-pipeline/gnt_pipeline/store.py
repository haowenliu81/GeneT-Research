"""Durable SQLite task store shared by Agent and Dashboard processes."""

from __future__ import annotations

import json
import os
import sqlite3
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass(frozen=True)
class TaskRecord:
    tool_call_id: str
    session_id: Optional[str]
    turn_id: Optional[str]
    pipeline_task_id: Optional[str]
    status: str
    stage: Optional[str]
    progress: float
    request_json: Dict[str, Any]
    result_json: Optional[Dict[str, Any]]
    full_result_json: Optional[Dict[str, Any]]
    error: Optional[str]
    created_at: str
    updated_at: str

    def public_snapshot(self) -> Dict[str, Any]:
        return {
            "schema_version": "task-v1",
            "tool_call_id": self.tool_call_id,
            "session_id": self.session_id,
            "turn_id": self.turn_id,
            "pipeline_task_id": self.pipeline_task_id,
            "status": self.status,
            "stage": self.stage,
            "progress": self.progress,
            "result": self.result_json,
            "error": self.error,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }


class TaskStore:
    def __init__(self, path: Path):
        self.path = path.expanduser().resolve()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._initialize()

    @classmethod
    def from_env(cls) -> "TaskStore":
        raw = os.getenv("GNT_PIPELINE_STATE_DB", "").strip()
        hermes_home = Path(
            os.path.expanduser(os.getenv("HERMES_HOME", "").strip())
        ) if os.getenv("HERMES_HOME", "").strip() else Path.home() / ".hermes"
        path = Path(os.path.expanduser(raw)) if raw else hermes_home / "gnt-pipeline/tasks.db"
        return cls(path)

    def _connect(self):
        connection = sqlite3.connect(str(self.path), timeout=30)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA busy_timeout=30000")
        return connection

    def _initialize(self) -> None:
        with self._lock, self._connect() as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.execute("PRAGMA foreign_keys=ON")
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS gnt_pipeline_tasks (
                    tool_call_id TEXT PRIMARY KEY,
                    session_id TEXT,
                    turn_id TEXT,
                    pipeline_task_id TEXT UNIQUE,
                    status TEXT NOT NULL,
                    stage TEXT,
                    progress REAL NOT NULL DEFAULT 0,
                    request_json TEXT NOT NULL,
                    result_json TEXT,
                    full_result_json TEXT,
                    error TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            columns = {
                str(row["name"])
                for row in connection.execute("PRAGMA table_info(gnt_pipeline_tasks)").fetchall()
            }
            if "full_result_json" not in columns:
                connection.execute(
                    "ALTER TABLE gnt_pipeline_tasks ADD COLUMN full_result_json TEXT"
                )
            connection.execute(
                "CREATE INDEX IF NOT EXISTS idx_gnt_tasks_session ON gnt_pipeline_tasks(session_id, updated_at)"
            )
            connection.commit()

    def create(
        self,
        tool_call_id: str,
        request_json: Dict[str, Any],
        session_id: Optional[str] = None,
        turn_id: Optional[str] = None,
    ) -> TaskRecord:
        timestamp = _now()
        with self._lock, self._connect() as connection:
            connection.execute(
                """
                INSERT INTO gnt_pipeline_tasks (
                    tool_call_id, session_id, turn_id, status, stage, progress,
                    request_json, created_at, updated_at
                ) VALUES (?, ?, ?, 'submitting', '准备请求', 0, ?, ?, ?)
                ON CONFLICT(tool_call_id) DO UPDATE SET
                    session_id=excluded.session_id,
                    turn_id=excluded.turn_id,
                    request_json=excluded.request_json,
                    updated_at=excluded.updated_at
                """,
                (
                    tool_call_id,
                    session_id,
                    turn_id,
                    json.dumps(request_json, ensure_ascii=False),
                    timestamp,
                    timestamp,
                ),
            )
            connection.commit()
        record = self.get_by_tool_call_id(tool_call_id)
        assert record is not None
        return record

    def bind_pipeline_task(self, tool_call_id: str, pipeline_task_id: str) -> None:
        self.update(
            tool_call_id,
            pipeline_task_id=pipeline_task_id,
            status="queued",
            stage="等待执行",
            progress=0.0,
        )

    def update(self, tool_call_id: str, **values: Any) -> None:
        allowed = {
            "pipeline_task_id",
            "status",
            "stage",
            "progress",
            "result_json",
            "full_result_json",
            "error",
        }
        unknown = set(values) - allowed
        if unknown:
            raise ValueError("Unknown task columns: %s" % sorted(unknown))
        if not values:
            return
        values["updated_at"] = _now()
        assignments = []
        parameters = []
        for key, value in values.items():
            assignments.append(key + "=?")
            if key in {"result_json", "full_result_json"} and value is not None:
                value = json.dumps(value, ensure_ascii=False)
            parameters.append(value)
        parameters.append(tool_call_id)
        with self._lock, self._connect() as connection:
            connection.execute(
                "UPDATE gnt_pipeline_tasks SET " + ", ".join(assignments) + " WHERE tool_call_id=?",
                parameters,
            )
            connection.commit()

    def complete(
        self,
        tool_call_id: str,
        result: Dict[str, Any],
        full_result: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.update(
            tool_call_id,
            status="done",
            stage="完成",
            progress=1.0,
            result_json=result,
            full_result_json=full_result,
            error=None,
        )

    def fail(self, tool_call_id: str, message: str, status: str = "error") -> None:
        self.update(tool_call_id, status=status, error=message)

    def prepare_retry(
        self,
        tool_call_id: str,
        pipeline_task_id: str,
        modules: List[str],
    ) -> None:
        self.update(
            tool_call_id,
            pipeline_task_id=pipeline_task_id,
            status="queued",
            stage="等待重试：" + "、".join(modules),
            progress=0.0,
            result_json=None,
            full_result_json=None,
            error=None,
        )

    def list_nonterminal(self) -> List[TaskRecord]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT * FROM gnt_pipeline_tasks
                WHERE pipeline_task_id IS NOT NULL
                  AND status IN ('submitting', 'queued', 'running')
                ORDER BY updated_at
                """
            ).fetchall()
        return [_record(row) for row in rows]

    def get_by_tool_call_id(self, tool_call_id: str) -> Optional[TaskRecord]:
        return self._get("tool_call_id", tool_call_id)

    def get_by_pipeline_task_id(self, pipeline_task_id: str) -> Optional[TaskRecord]:
        return self._get("pipeline_task_id", pipeline_task_id)

    def _get(self, column: str, value: str) -> Optional[TaskRecord]:
        if column not in {"tool_call_id", "pipeline_task_id"}:
            raise ValueError("Invalid lookup column")
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM gnt_pipeline_tasks WHERE " + column + "=?", (value,)
            ).fetchone()
        return _record(row) if row else None


def _record(row: sqlite3.Row) -> TaskRecord:
    return TaskRecord(
        tool_call_id=row["tool_call_id"],
        session_id=row["session_id"],
        turn_id=row["turn_id"],
        pipeline_task_id=row["pipeline_task_id"],
        status=row["status"],
        stage=row["stage"],
        progress=float(row["progress"] or 0),
        request_json=json.loads(row["request_json"]),
        result_json=json.loads(row["result_json"]) if row["result_json"] else None,
        full_result_json=(
            json.loads(row["full_result_json"]) if row["full_result_json"] else None
        ),
        error=row["error"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )
