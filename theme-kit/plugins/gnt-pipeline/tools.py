"""Hermes tool handler.

This module deliberately contains no UI code and no LLM-generated request
construction. The Agent selects typed arguments; deterministic Python code
validates and maps those arguments to the upstream API.
"""

from __future__ import annotations

import json
import logging
import os
import uuid
from pathlib import Path
from typing import Any, Dict

from .gnt_pipeline.contract import PipelineRequestV1
from .gnt_pipeline.errors import GntPipelineError
from .gnt_pipeline.runtime import get_runtime, refresh_pipeline_env
from .gnt_pipeline.service import RunContext

log = logging.getLogger(__name__)


def pipeline_is_configured() -> bool:
    refresh_pipeline_env()
    return bool(os.getenv("GNT_PIPELINE_URL", "").strip())


def _workspace_root(task_id: str) -> Path:
    try:
        from tools.file_tools import _resolve_base_dir

        resolved = _resolve_base_dir(task_id)
        return Path(str(resolved)).expanduser().resolve()
    except Exception:
        configured = os.getenv("GNT_PIPELINE_WORKSPACE_ROOT", "").strip()
        return Path(configured or os.getcwd()).expanduser().resolve()


def _error_result(code: str, message: str, correlation_id: str) -> str:
    return json.dumps(
        {
            "schema_version": "tool-result-v1",
            "status": "error",
            "error": {"code": code, "message": message},
            "correlation_id": correlation_id,
            "clinical_notice": (
                "研究用途结果，不构成临床诊断；如涉及患者处置，请由具备资质的专业人员复核。"
            ),
        },
        ensure_ascii=False,
    )


def gnt_pipeline_diagnose(args: Dict[str, Any], **kwargs: Any) -> str:
    """Validate a tool call, execute the Pipeline, and return compact JSON."""
    tool_call_id = str(kwargs.get("tool_call_id") or "").strip()
    correlation_id = tool_call_id or "gnt-" + uuid.uuid4().hex
    session_id = str(kwargs.get("session_id") or "").strip() or None
    turn_id = str(kwargs.get("turn_id") or "").strip() or None
    execution_task_id = str(kwargs.get("task_id") or session_id or "default")

    try:
        request = PipelineRequestV1.from_tool_args(args)
        runtime = get_runtime()
        result = runtime.service.start_async(
            request=request,
            workspace_root=_workspace_root(execution_task_id),
            context=RunContext(
                tool_call_id=correlation_id,
                session_id=session_id,
                turn_id=turn_id,
            ),
        )
        return json.dumps(result, ensure_ascii=False)
    except GntPipelineError as exc:
        return _error_result(exc.code, exc.public_message, correlation_id)
    except Exception:
        # Never log case text or file payloads. The correlation ID is enough to
        # connect server logs to a durable task record.
        log.exception("Unexpected GNT Pipeline failure correlation_id=%s", correlation_id)
        return _error_result(
            "internal_error",
            "罕见病分析服务发生内部错误，请使用关联 ID 联系管理员。",
            correlation_id,
        )
