"""Read-only Dashboard API for durable GNT Pipeline task recovery."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from gnt_pipeline.runtime import get_runtime  # noqa: E402

router = APIRouter()


class RetryModulesRequest(BaseModel):
    modules: list[str] = Field(min_length=1, max_length=3)


@router.get("/health")
def health():
    runtime = get_runtime()
    try:
        upstream = runtime.client.get_health()
        upstream_ok = upstream.get("ok") is not False
        upstream_error = None
    except Exception as exc:
        upstream = None
        upstream_ok = False
        upstream_error = getattr(exc, "public_message", None) or "Pipeline server is unavailable"
    return {
        "ok": upstream_ok,
        "service": "gnt-pipeline",
        "contract": "task-v1",
        "state_db": runtime.store.path.name,
        "upstream": upstream,
        "upstream_error": upstream_error,
    }


@router.get("/tasks/by-tool-call/{tool_call_id}")
def task_by_tool_call(tool_call_id: str):
    record = get_runtime().store.get_by_tool_call_id(tool_call_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return record.public_snapshot()


@router.get("/tasks/by-tool-call/{tool_call_id}/result")
def full_result_by_tool_call(tool_call_id: str):
    """Return a durable local result for a specialized renderer.

    New tasks persist the full upstream payload when polling reaches a terminal
    state. Older task rows still have a compact normalized result, which is
    truthful and sufficient for a reduced Canvas. Only an unfinished legacy
    row with no local result falls back to the upstream API.
    """
    runtime = get_runtime()
    record = runtime.store.get_by_tool_call_id(tool_call_id)
    if record is None or not record.pipeline_task_id:
        raise HTTPException(status_code=404, detail="Pipeline task not found")
    if record.full_result_json is not None:
        return record.full_result_json
    if record.result_json is not None:
        return {
            "task_id": record.pipeline_task_id,
            "status": record.status,
            "result": record.result_json,
            "source": "local-normalized",
        }
    try:
        return runtime.client.get_task(record.pipeline_task_id)
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Pipeline result is not yet available locally",
        ) from exc


@router.get("/tasks/by-pipeline-id/{pipeline_task_id}")
def task_by_pipeline_id(pipeline_task_id: str):
    record = get_runtime().store.get_by_pipeline_task_id(pipeline_task_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return record.public_snapshot()


@router.post("/tasks/by-tool-call/{tool_call_id}/retry")
def retry_failed_modules(tool_call_id: str, body: RetryModulesRequest):
    runtime = get_runtime()
    try:
        return runtime.service.retry_modules(tool_call_id, body.modules)
    except Exception as exc:
        public_message = getattr(exc, "public_message", None)
        code = getattr(exc, "code", "module_retry_failed")
        raise HTTPException(
            status_code=409 if code == "module_retry_not_supported" else 400,
            detail={
                "code": code,
                "message": public_message or "失败模块重试未能启动。",
            },
        ) from exc
