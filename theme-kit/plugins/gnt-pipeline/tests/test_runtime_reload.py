"""Ensure Pipeline URL changes recreate the HTTP client without app restart.

Critical product invariant: after Settings writes a new GNT_PIPELINE_URL into
``~/.hermes/.env``, the next GeneT submit must POST to the new origin's
``/pipeline/run`` — not the stale process-cached client.
"""

from __future__ import annotations

import os
from pathlib import Path
from unittest.mock import patch

import pytest

from gnt_pipeline.runtime import get_runtime, reset_runtime_for_tests


class _Response:
    status_code = 200

    def json(self):
        return {"task_id": "task-reload"}


class _UrlCapturingHttpx:
    def __init__(self):
        self.urls: list[str] = []

    def post(self, url, *, data, files, headers, timeout):
        self.urls.append(url)
        return _Response()


@pytest.fixture(autouse=True)
def _clean_runtime(monkeypatch, tmp_path: Path):
    reset_runtime_for_tests()
    monkeypatch.setenv("HERMES_HOME", str(tmp_path))
    monkeypatch.setenv("GNT_PIPELINE_URL", "http://pipeline-a.test:9809")
    (tmp_path / ".env").write_text("GNT_PIPELINE_URL=http://pipeline-a.test:9809\n", encoding="utf-8")
    yield
    reset_runtime_for_tests()


def test_get_runtime_rebuilds_client_when_env_url_changes(monkeypatch, tmp_path: Path):
    first = get_runtime()
    assert first.client.config.base_url == "http://pipeline-a.test:9809"

    (tmp_path / ".env").write_text("GNT_PIPELINE_URL=http://pipeline-b.test:9810\n", encoding="utf-8")
    monkeypatch.setenv("GNT_PIPELINE_URL", "http://stale-shell.test:1")

    second = get_runtime()
    assert second is not first
    assert second.store is first.store
    assert second.client.config.base_url == "http://pipeline-b.test:9810"
    assert os.environ.get("GNT_PIPELINE_URL") == "http://pipeline-b.test:9810"


def test_get_runtime_reuses_client_when_url_unchanged():
    first = get_runtime()
    second = get_runtime()
    assert second is first
    assert second.client is first.client


def test_next_submit_posts_to_new_pipeline_run_url_after_env_change(monkeypatch, tmp_path: Path):
    """Settings save → .env change → next GeneT submit must hit the new host."""
    first = get_runtime()
    httpx = _UrlCapturingHttpx()

    with patch("gnt_pipeline.client._httpx", return_value=httpx):
        first.client.submit({"analysis_mode": "phenotype_only"}, [], "call-old")

    assert httpx.urls == ["http://pipeline-a.test:9809/pipeline/run"]

    # Simulate Desktop Settings writing a new origin while the long-lived
    # agent process still has a stale shell env (or a cached client).
    (tmp_path / ".env").write_text("GNT_PIPELINE_URL=http://pipeline-b.test:9810\n", encoding="utf-8")
    monkeypatch.setenv("GNT_PIPELINE_URL", "http://pipeline-a.test:9809")

    second = get_runtime()
    assert second.client is not first.client
    assert second.client.config.base_url == "http://pipeline-b.test:9810"

    with patch("gnt_pipeline.client._httpx", return_value=httpx):
        second.client.submit({"analysis_mode": "phenotype_only"}, [], "call-new")

    assert httpx.urls == [
        "http://pipeline-a.test:9809/pipeline/run",
        "http://pipeline-b.test:9810/pipeline/run",
    ]
    assert httpx.urls[-1] != httpx.urls[0]
