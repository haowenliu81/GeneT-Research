"""Small server-side helpers for optional Pipeline inference modules.

Copy this module into the 9809 server package and use ``dependency_status`` in
``/health``. A missing optional dependency must become a non-retryable
module-level result, not abort or invalidate the graph and variant results
produced by the earlier stages. Only transient failures should be exposed as
retryable.
"""

from __future__ import annotations

from typing import Callable

from medreason_preflight import dependency_report


def dependency_status() -> dict:
    return {"medreason": dependency_report()}


def run_optional_module(name: str, operation: Callable[[], dict]) -> dict:
    try:
        return operation()
    except ModuleNotFoundError as exc:
        return {
            "status": "skipped",
            "error_code": "dependency_missing",
            "message": f"{name} dependency is missing: {exc.name}",
            "retryable": False,
        }
