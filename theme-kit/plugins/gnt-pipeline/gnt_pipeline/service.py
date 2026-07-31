"""Durable orchestration shared by Hermes Agent and Dashboard clients."""

from __future__ import annotations

import time
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional

from .adapter import PipelineRequestAdapter
from .contract import PipelineRequestV1
from .errors import PipelineApiError, PipelineTimeoutError
from .normalizer import normalize_done_task, normalize_failure_task
from .store import TaskStore


@dataclass(frozen=True)
class RunContext:
    tool_call_id: str
    session_id: Optional[str] = None
    turn_id: Optional[str] = None


class PipelineService:
    def __init__(
        self,
        client,
        adapter: PipelineRequestAdapter,
        store: TaskStore,
        poll_seconds: float = 2.0,
        max_runtime_seconds: float = 7200.0,
        sleep_fn=time.sleep,
        monotonic_fn=time.monotonic,
    ):
        self.client = client
        self.adapter = adapter
        self.store = store
        self.poll_seconds = poll_seconds
        self.max_runtime_seconds = max_runtime_seconds
        self.sleep_fn = sleep_fn
        self.monotonic_fn = monotonic_fn
        self._monitor_lock = threading.Lock()
        self._monitors: Dict[str, threading.Thread] = {}

    def run(
        self,
        request: PipelineRequestV1,
        workspace_root: Path,
        context: RunContext,
    ):
        existing = self.store.get_by_tool_call_id(context.tool_call_id)
        if existing is not None and existing.status == "done" and existing.result_json:
            return existing.result_json

        pipeline_task_id = existing.pipeline_task_id if existing is not None else None
        try:
            if pipeline_task_id is None:
                if existing is not None:
                    raise PipelineApiError(
                        "Cannot safely replay an indeterminate submission",
                        public_message=(
                            "上一次提交状态不确定，为避免重复分析，本次没有自动重提；"
                            "请重新发起一次罕见病诊断。"
                        ),
                        code="indeterminate_submission",
                    )
                self.store.create(
                    context.tool_call_id,
                    request.audit_dict(),
                    session_id=context.session_id,
                    turn_id=context.turn_id,
                )
                fields, uploads = self.adapter.build(request, workspace_root)
                pipeline_task_id = self.client.submit(fields, uploads, context.tool_call_id)
                self.store.bind_pipeline_task(context.tool_call_id, pipeline_task_id)
            started = self.monotonic_fn()

            while True:
                task = self.client.get_task(pipeline_task_id)
                status = _status(task)
                stage = str(task.get("stage") or task.get("current_stage") or "运行中")[:200]
                progress = _progress(task.get("progress"), stage, status)

                if status == "done":
                    result = normalize_done_task(task, pipeline_task_id)
                    self.store.complete(
                        context.tool_call_id,
                        result,
                        full_result=task,
                    )
                    return result
                if status in {"error", "failed", "cancelled", "canceled"}:
                    result = normalize_failure_task(task, pipeline_task_id)
                    self.store.update(
                        context.tool_call_id,
                        status="error" if status in {"error", "failed"} else "cancelled",
                        result_json=result,
                        full_result_json=task,
                        error=result["error"]["message"],
                    )
                    return result
                self.store.update(
                    context.tool_call_id,
                    status=status,
                    stage=stage,
                    progress=progress,
                )
                if self.monotonic_fn() - started >= self.max_runtime_seconds:
                    self.store.fail(context.tool_call_id, "Pipeline polling timed out", status="timeout")
                    raise PipelineTimeoutError("Pipeline polling timed out")
                self.sleep_fn(self.poll_seconds)
        except PipelineTimeoutError as exc:
            self.store.fail(context.tool_call_id, exc.public_message, status="timeout")
            raise
        except PipelineApiError as exc:
            self.store.fail(context.tool_call_id, exc.public_message)
            raise
        except Exception:
            self.store.fail(context.tool_call_id, "Pipeline adapter failed")
            raise

    def start_async(
        self,
        request: PipelineRequestV1,
        workspace_root: Path,
        context: RunContext,
    ):
        """Submit quickly and poll in a daemon thread.

        The upstream API is already task-based. This method preserves that
        asynchronous boundary instead of making a Hermes tool call occupy the
        entire Agent turn for many minutes.
        """
        existing = self.store.get_by_tool_call_id(context.tool_call_id)
        if existing is not None and existing.result_json is not None and existing.status in {
            "done",
            "error",
            "cancelled",
            "timeout",
        }:
            return existing.result_json

        pipeline_task_id = existing.pipeline_task_id if existing is not None else None
        try:
            if pipeline_task_id is None:
                if existing is not None:
                    raise PipelineApiError(
                        "Cannot safely replay an indeterminate submission",
                        public_message=(
                            "上一次提交状态不确定，为避免重复分析，本次没有自动重提；"
                            "请重新发起一次罕见病诊断。"
                        ),
                        code="indeterminate_submission",
                    )
                self.store.create(
                    context.tool_call_id,
                    request.audit_dict(),
                    session_id=context.session_id,
                    turn_id=context.turn_id,
                )
                fields, uploads = self.adapter.build(request, workspace_root)
                pipeline_task_id = self.client.submit(fields, uploads, context.tool_call_id)
                self.store.bind_pipeline_task(context.tool_call_id, pipeline_task_id)
            self._start_monitor(context.tool_call_id, pipeline_task_id)
            record = self.store.get_by_tool_call_id(context.tool_call_id)
            return _pending_result(record, pipeline_task_id)
        except PipelineApiError as exc:
            self.store.fail(context.tool_call_id, exc.public_message)
            raise
        except Exception:
            self.store.fail(context.tool_call_id, "Pipeline adapter failed")
            raise

    def resume_pending(self) -> None:
        """Resume polling durable in-flight tasks after a Desktop restart."""
        for record in self.store.list_nonterminal():
            if record.pipeline_task_id:
                self._start_monitor(record.tool_call_id, record.pipeline_task_id)

    def retry_modules(self, tool_call_id: str, modules: List[str]):
        allowed = {"medreason", "bioreason", "crossvalidation"}
        requested = list(dict.fromkeys(str(module).strip() for module in modules))
        if not requested or any(module not in allowed for module in requested):
            raise PipelineApiError(
                "Invalid retry modules",
                public_message="请选择可重试的推理模块。",
                code="invalid_retry_modules",
            )

        record = self.store.get_by_tool_call_id(tool_call_id)
        if record is None or not record.pipeline_task_id:
            raise PipelineApiError(
                "Pipeline task not found",
                public_message="没有找到可重试的 Pipeline 任务。",
                code="pipeline_task_not_found",
            )

        response = self.client.retry_modules(record.pipeline_task_id, requested)
        next_task_id = str(response.get("task_id") or record.pipeline_task_id).strip()
        self.store.prepare_retry(tool_call_id, next_task_id, requested)
        self._start_monitor(tool_call_id, next_task_id)
        refreshed = self.store.get_by_tool_call_id(tool_call_id)
        return refreshed.public_snapshot() if refreshed is not None else {}

    def _start_monitor(self, tool_call_id: str, pipeline_task_id: str) -> None:
        with self._monitor_lock:
            existing = self._monitors.get(tool_call_id)
            if existing is not None and existing.is_alive():
                return
            monitor = threading.Thread(
                target=self._monitor,
                args=(tool_call_id, pipeline_task_id),
                name="gnt-pipeline-" + tool_call_id[-12:],
                daemon=True,
            )
            self._monitors[tool_call_id] = monitor
            monitor.start()

    def _monitor(self, tool_call_id: str, pipeline_task_id: str) -> None:
        started = self.monotonic_fn()
        try:
            while True:
                task = self.client.get_task(pipeline_task_id)
                status = _status(task)
                stage = str(task.get("stage") or task.get("current_stage") or "运行中")[:200]
                progress = _progress(task.get("progress"), stage, status)

                if status == "done":
                    result = normalize_done_task(task, pipeline_task_id)
                    self.store.complete(tool_call_id, result, full_result=task)
                    return
                if status in {"error", "failed", "cancelled", "canceled"}:
                    result = normalize_failure_task(task, pipeline_task_id)
                    self.store.update(
                        tool_call_id,
                        status="error" if status in {"error", "failed"} else "cancelled",
                        result_json=result,
                        full_result_json=task,
                        error=result["error"]["message"],
                    )
                    return
                self.store.update(
                    tool_call_id,
                    status=status,
                    stage=stage,
                    progress=progress,
                )
                if self.monotonic_fn() - started >= self.max_runtime_seconds:
                    result = normalize_failure_task(
                        {"error": "Pipeline polling timed out"},
                        pipeline_task_id,
                    )
                    self.store.update(
                        tool_call_id,
                        status="timeout",
                        result_json=result,
                        error=result["error"]["message"],
                    )
                    return
                self.sleep_fn(self.poll_seconds)
        except PipelineApiError as exc:
            result = normalize_failure_task(
                {"error": exc.public_message},
                pipeline_task_id,
            )
            self.store.update(
                tool_call_id,
                status="error",
                result_json=result,
                error=exc.public_message,
            )
        except Exception:
            result = normalize_failure_task(
                {"error": "Pipeline background monitor failed"},
                pipeline_task_id,
            )
            self.store.update(
                tool_call_id,
                status="error",
                result_json=result,
                error=result["error"]["message"],
            )
        finally:
            with self._monitor_lock:
                current = self._monitors.get(tool_call_id)
                if current is threading.current_thread():
                    self._monitors.pop(tool_call_id, None)


def _status(task) -> str:
    raw = str(task.get("status") or "running").strip().lower()
    aliases = {
        "pending": "queued",
        "processing": "running",
        "success": "done",
        "completed": "done",
        "complete": "done",
        "failure": "error",
    }
    return aliases.get(raw, raw)


def _progress(value, stage: str, status: str) -> float:
    if status == "done":
        return 1.0
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        number = float(value)
        if number > 1:
            number /= 100.0
        return max(0.0, min(number, 0.99))
    stages = ["①IR", "② VCF注释", "③动态图", "④MedReason", "⑤BioReason", "⑥交叉验证"]
    for index, name in enumerate(stages):
        if name in stage:
            return round((index + 0.5) / len(stages), 3)
    return 0.05 if status in {"queued", "submitting"} else 0.1


def _pending_result(record, pipeline_task_id: str):
    status = record.status if record is not None else "queued"
    stage = record.stage if record is not None else "等待执行"
    return {
        "schema_version": "tool-result-v1",
        "status": status if status in {"submitting", "queued", "running"} else "queued",
        "pipeline_task_id": pipeline_task_id,
        "stage": stage,
        "full_result_available": False,
        "clinical_notice": (
            "研究用途结果，不构成临床诊断；患者处置需由具备资质的专业人员复核。"
        ),
        "agent_instruction": (
            "Pipeline 已进入后台执行。当前不要推断尚未生成的医学结论；"
            "结果完成后再基于持久化结果进行解释。"
        ),
    }
