"""Lazy process-local runtime with a process-shared SQLite state store."""

from __future__ import annotations

import os
import threading
from dataclasses import dataclass
from pathlib import Path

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


def refresh_pipeline_env() -> None:
    """Reload ``~/.hermes/.env`` so Settings changes apply without app restart.

    Desktop writes ``GNT_PIPELINE_URL`` to the env file and may restart only the
    messaging gateway. Long-lived ``hermes serve`` / agent processes keep their
    original ``os.environ``, so the plugin must re-read the file before use.
    """
    try:
        from hermes_cli.env_loader import load_hermes_dotenv

        hermes_home = os.getenv("HERMES_HOME") or str(Path.home() / ".hermes")
        load_hermes_dotenv(hermes_home=hermes_home)
        return
    except Exception:
        pass

    try:
        from dotenv import load_dotenv

        hermes_home = Path(os.getenv("HERMES_HOME") or (Path.home() / ".hermes"))
        env_path = hermes_home / ".env"
        if env_path.is_file():
            load_dotenv(str(env_path), override=True)
    except Exception:
        return


def _client_config_fingerprint(config: PipelineClientConfig) -> tuple:
    return (
        config.base_url.rstrip("/"),
        config.api_key or "",
        float(config.timeout_seconds),
        int(config.transient_retries),
        int(config.max_decompressed_upload_bytes),
    )


def get_runtime() -> Runtime:
    """Return the process runtime, recreating the HTTP client when URL/key change."""
    global _runtime
    refresh_pipeline_env()
    with _lock:
        config = PipelineClientConfig.from_env()
        if _runtime is not None and _client_config_fingerprint(
            _runtime.client.config
        ) == _client_config_fingerprint(config):
            return _runtime

        store = _runtime.store if _runtime is not None else TaskStore.from_env()
        first_create = _runtime is None
        client = PipelineClient(config)
        adapter = PipelineRequestAdapter(
            max_upload_bytes=int(os.getenv("GNT_PIPELINE_MAX_UPLOAD_BYTES", "2147483648")),
            verify_vcf_header=_env_bool("GNT_PIPELINE_VERIFY_VCF_HEADER", True),
        )
        service = PipelineService(
            client=client,
            adapter=adapter,
            store=store,
            poll_seconds=float(os.getenv("GNT_PIPELINE_POLL_SECONDS", "2")),
            max_runtime_seconds=float(os.getenv("GNT_PIPELINE_MAX_RUNTIME_SECONDS", "7200")),
        )
        if first_create:
            # Only resume durable in-flight tasks once per process. A later URL
            # change must not re-bind old remote task IDs to a new upstream.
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
