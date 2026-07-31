"""Lazy process-local runtime with a process-shared SQLite state store."""

from __future__ import annotations

import os
import threading
from dataclasses import dataclass

from .adapter import PipelineRequestAdapter
from .client import PipelineClient, PipelineClientConfig
from .service import PipelineService
from .store import TaskStore


@dataclass(frozen=True)
class Runtime:
    service: PipelineService
    store: TaskStore
    client: PipelineClient


_runtime = None
_lock = threading.Lock()


def get_runtime() -> Runtime:
    global _runtime
    if _runtime is not None:
        return _runtime
    with _lock:
        if _runtime is None:
            store = TaskStore.from_env()
            client = PipelineClient(PipelineClientConfig.from_env())
            adapter = PipelineRequestAdapter(
                max_upload_bytes=int(os.getenv("GNT_PIPELINE_MAX_UPLOAD_BYTES", "2147483648")),
                verify_vcf_header=_env_bool("GNT_PIPELINE_VERIFY_VCF_HEADER", True),
            )
            service = PipelineService(
                client=client,
                adapter=adapter,
                store=store,
                poll_seconds=float(os.getenv("GNT_PIPELINE_POLL_SECONDS", "2")),
                max_runtime_seconds=float(
                    os.getenv("GNT_PIPELINE_MAX_RUNTIME_SECONDS", "7200")
                ),
            )
            service.resume_pending()
            _runtime = Runtime(service=service, store=store, client=client)
    return _runtime


def reset_runtime_for_tests() -> None:
    global _runtime
    with _lock:
        _runtime = None


def _env_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() not in {"0", "false", "no", "off"}
