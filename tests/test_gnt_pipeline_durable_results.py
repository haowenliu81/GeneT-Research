"""Regression tests for durable GNT Pipeline task rendering data."""

from __future__ import annotations

import importlib.util
import json
import sqlite3
import sys
import time
from pathlib import Path
from types import SimpleNamespace

from hermes_state import SessionDB

PLUGIN_ROOT = (
    Path(__file__).resolve().parents[1]
    / "theme-kit"
    / "plugins"
    / "gnt-pipeline"
)
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from gnt_pipeline.service import PipelineService, RunContext  # noqa: E402
from gnt_pipeline.store import TaskStore  # noqa: E402
from gnt_pipeline.normalizer import normalize_done_task  # noqa: E402


class _Request:
    def audit_dict(self):
        return {"schema_version": "request-v1", "analysis_mode": "single"}


class _Adapter:
    def build(self, _request, _workspace_root):
        return {"analysis_mode": "single"}, []


class _Client:
    def __init__(self, task):
        self.task = task
        self.get_calls = 0

    def submit(self, _fields, _uploads, _request_id):
        return "pipeline-1"

    def get_task(self, _task_id):
        self.get_calls += 1
        return self.task


class _SequencedClient(_Client):
    def __init__(self, tasks):
        super().__init__(tasks[-1])
        self.tasks = list(tasks)
        self.retry_calls = []

    def get_task(self, _task_id):
        self.get_calls += 1
        if len(self.tasks) > 1:
            return self.tasks.pop(0)
        return self.tasks[0]

    def retry_modules(self, task_id, modules):
        self.retry_calls.append((task_id, modules))
        self.tasks = [
            {"status": "running", "stage": "④MedReason", "progress": 0.7},
            {
                "status": "done",
                "stage": "完成",
                "result": {
                    "graph": {"nodes": {}, "edges": []},
                    "medreason": {"status": "ok"},
                    "bioreason": {"status": "ok"},
                    "crossvalidation": {"status": "ok"},
                },
            },
        ]
        return {"task_id": task_id}


def _load_plugin_api():
    path = PLUGIN_ROOT / "dashboard" / "plugin_api.py"
    spec = importlib.util.spec_from_file_location("gnt_pipeline_test_plugin_api", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_store_migrates_legacy_rows_without_losing_compact_results(tmp_path):
    db_path = tmp_path / "legacy.db"
    with sqlite3.connect(db_path) as connection:
        connection.execute(
            """
            CREATE TABLE gnt_pipeline_tasks (
                tool_call_id TEXT PRIMARY KEY,
                session_id TEXT,
                turn_id TEXT,
                pipeline_task_id TEXT UNIQUE,
                status TEXT NOT NULL,
                stage TEXT,
                progress REAL NOT NULL DEFAULT 0,
                request_json TEXT NOT NULL,
                result_json TEXT,
                error TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        connection.execute(
            """
            INSERT INTO gnt_pipeline_tasks (
                tool_call_id, pipeline_task_id, status, stage, progress,
                request_json, result_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "legacy-tool",
                "legacy-pipeline",
                "done",
                "完成",
                1.0,
                "{}",
                json.dumps({"status": "done"}),
                "2026-01-01T00:00:00+00:00",
                "2026-01-01T00:00:00+00:00",
            ),
        )

    store = TaskStore(db_path)
    record = store.get_by_tool_call_id("legacy-tool")

    assert record is not None
    assert record.result_json == {"status": "done"}
    assert record.full_result_json is None
    with sqlite3.connect(db_path) as connection:
        columns = {
            row[1]
            for row in connection.execute(
                "PRAGMA table_info(gnt_pipeline_tasks)"
            ).fetchall()
        }
    assert "full_result_json" in columns


def test_session_db_replaces_queued_tool_result_in_place(tmp_path):
    db = SessionDB(db_path=tmp_path / "state.db")
    db.create_session("gnt-session", source="tui", model="test")
    db.append_message(
        session_id="gnt-session",
        role="assistant",
        content="",
        tool_calls=[
            {
                "id": "gnt-tool-1",
                "type": "function",
                "function": {"name": "gnt_pipeline_diagnose", "arguments": "{}"},
            }
        ],
    )
    db.append_message(
        session_id="gnt-session",
        role="tool",
        content='{"status":"queued"}',
        tool_name="gnt_pipeline_diagnose",
        tool_call_id="gnt-tool-1",
    )

    assert db.update_tool_result(
        "gnt-session",
        "gnt-tool-1",
        '{"status":"partial_success"}',
    )
    conversation = db.get_messages_as_conversation("gnt-session")

    assert len(conversation) == 2
    assert conversation[1]["tool_call_id"] == "gnt-tool-1"
    assert json.loads(conversation[1]["content"])["status"] == "partial_success"
    db.close()


def test_service_persists_full_upstream_payload_at_completion(tmp_path):
    full_task = {
        "task_id": "pipeline-1",
        "status": "done",
        "stage": "完成",
        "result": {
            "patient_id": "patient-1",
            "ir": {"phenotypes": ["HP:0009067"]},
            "graph": {"nodes": {}, "edges": []},
        },
    }
    client = _Client(full_task)
    store = TaskStore(tmp_path / "tasks.db")
    service = PipelineService(
        client=client,
        adapter=_Adapter(),
        store=store,
        poll_seconds=0,
        sleep_fn=lambda _seconds: None,
    )

    result = service.run(
        request=_Request(),
        workspace_root=tmp_path,
        context=RunContext(tool_call_id="tool-1"),
    )
    record = store.get_by_tool_call_id("tool-1")

    assert result["status"] == "done"
    assert record is not None
    assert record.result_json == result
    assert record.full_result_json == full_task


def test_done_task_with_failed_optional_module_is_partial_success():
    task = {
        "status": "done",
        "result": {
            "patient_id": "patient-1",
            "ir": {"phenotypes": ["HP:0003323"]},
            "graph": {
                "nodes": {
                    "variant-1": {
                        "type": "Variant",
                        "label": "PFN1 p.Met114Thr",
                        "properties": {"gene_symbol": "PFN1"},
                    }
                },
                "edges": [],
            },
            "medreason": {
                "status": "error",
                "error": "No module named 'langchain_openai'",
            },
            "bioreason": {"status": "ok"},
            "crossvalidation": {"status": "skipped"},
        },
    }

    result = normalize_done_task(task, "pipeline-partial")

    assert result["status"] == "partial_success"
    assert result["aggregate_status"] == "partial_success"
    assert result["summary"]["failed_modules"] == ["medreason"]
    assert result["retryable_modules"] == []
    assert result["summary"]["candidate_variants"][0]["gene"] == "PFN1"
    assert "langchain_openai" in result["warnings"][0]
    assert "不要把模块失败解释为阴性结果" in result["agent_instruction"]


def test_done_task_without_failed_modules_remains_done():
    task = {
        "status": "done",
        "result": {
            "graph": {"nodes": {}, "edges": []},
            "medreason": {"status": "ok"},
            "bioreason": {"status": "ok"},
            "crossvalidation": {"status": "ok"},
        },
    }

    result = normalize_done_task(task, "pipeline-ok")

    assert result["status"] == "done"
    assert result["retryable_modules"] == []


def test_async_service_returns_queued_before_terminal_result_is_ready(tmp_path):
    client = _SequencedClient(
        [
            {"status": "running", "stage": "⑤BioReason", "progress": 0.8},
            {
                "status": "done",
                "stage": "完成",
                "result": {
                    "graph": {"nodes": {}, "edges": []},
                    "medreason": {"status": "error", "error": "dependency missing"},
                    "bioreason": {"status": "ok"},
                    "crossvalidation": {"status": "skipped"},
                },
            },
        ]
    )
    store = TaskStore(tmp_path / "async.db")
    service = PipelineService(
        client=client,
        adapter=_Adapter(),
        store=store,
        poll_seconds=0,
        sleep_fn=lambda _seconds: None,
    )

    submitted = service.start_async(
        request=_Request(),
        workspace_root=tmp_path,
        context=RunContext(tool_call_id="tool-async"),
    )

    assert submitted["status"] in {"queued", "running"}
    deadline = time.time() + 2
    record = store.get_by_tool_call_id("tool-async")
    while record is not None and record.status != "done" and time.time() < deadline:
        time.sleep(0.01)
        record = store.get_by_tool_call_id("tool-async")

    assert record is not None
    assert record.status == "done"
    assert record.result_json["status"] == "partial_success"
    assert record.full_result_json["status"] == "done"


def test_retry_modules_reuses_pipeline_task_and_replaces_partial_result(tmp_path):
    client = _SequencedClient(
        [
            {
                "status": "done",
                "result": {
                    "graph": {"nodes": {}, "edges": []},
                    "medreason": {"status": "ok"},
                    "bioreason": {"status": "ok"},
                    "crossvalidation": {"status": "ok"},
                },
            }
        ]
    )
    store = TaskStore(tmp_path / "retry.db")
    store.create("tool-retry", {"analysis_mode": "single"})
    store.bind_pipeline_task("tool-retry", "pipeline-1")
    store.complete(
        "tool-retry",
        {
            "status": "partial_success",
            "retryable_modules": ["medreason"],
        },
    )
    service = PipelineService(
        client=client,
        adapter=_Adapter(),
        store=store,
        poll_seconds=0,
        sleep_fn=lambda _seconds: None,
    )

    snapshot = service.retry_modules("tool-retry", ["medreason"])

    assert snapshot["status"] in {"queued", "running", "done"}
    assert client.retry_calls == [("pipeline-1", ["medreason"])]
    deadline = time.time() + 2
    record = store.get_by_tool_call_id("tool-retry")
    while record is not None and record.status != "done" and time.time() < deadline:
        time.sleep(0.01)
        record = store.get_by_tool_call_id("tool-retry")
    assert record is not None
    assert record.result_json["status"] == "done"


def test_result_endpoint_uses_local_full_payload_without_remote_request(tmp_path, monkeypatch):
    full_task = {
        "task_id": "pipeline-1",
        "status": "done",
        "result": {"graph": {"nodes": {"variant-1": {"type": "variant"}}}},
    }
    store = TaskStore(tmp_path / "tasks.db")
    store.create("tool-1", {"analysis_mode": "single"})
    store.bind_pipeline_task("tool-1", "pipeline-1")
    store.complete("tool-1", {"status": "done"}, full_result=full_task)

    class _FailingClient:
        def get_task(self, _task_id):
            raise AssertionError("completed local results must not re-fetch upstream")

    plugin_api = _load_plugin_api()
    monkeypatch.setattr(
        plugin_api,
        "get_runtime",
        lambda: SimpleNamespace(store=store, client=_FailingClient()),
    )

    assert plugin_api.full_result_by_tool_call("tool-1") == full_task


def test_result_endpoint_serves_legacy_compact_result_without_remote_request(tmp_path, monkeypatch):
    store = TaskStore(tmp_path / "tasks.db")
    store.create("legacy-tool", {"analysis_mode": "single"})
    store.bind_pipeline_task("legacy-tool", "legacy-pipeline")
    store.complete("legacy-tool", {"status": "done", "summary": {"graph_node_count": 2}})

    class _FailingClient:
        def get_task(self, _task_id):
            raise AssertionError("legacy compact results must remain locally renderable")

    plugin_api = _load_plugin_api()
    monkeypatch.setattr(
        plugin_api,
        "get_runtime",
        lambda: SimpleNamespace(store=store, client=_FailingClient()),
    )

    response = plugin_api.full_result_by_tool_call("legacy-tool")
    assert response["source"] == "local-normalized"
    assert response["result"]["status"] == "done"
