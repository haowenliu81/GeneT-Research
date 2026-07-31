"""HTTP client for the existing GNT Pipeline v0.1 server contract."""

from __future__ import annotations

import gzip
import os
import tempfile
import time
from contextlib import ExitStack
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import quote

from .adapter import ResolvedUpload
from .errors import PipelineApiError

_GZIP_MAGIC = b"\x1f\x8b"
_UPLOAD_COPY_CHUNK_BYTES = 1024 * 1024
_SPOOLED_MEMORY_BYTES = 8 * 1024 * 1024


@dataclass(frozen=True)
class PipelineClientConfig:
    base_url: str
    api_key: Optional[str] = None
    timeout_seconds: float = 60.0
    transient_retries: int = 3
    max_decompressed_upload_bytes: int = 2147483648

    @classmethod
    def from_env(cls) -> "PipelineClientConfig":
        base_url = os.getenv("GNT_PIPELINE_URL", "").strip()
        if not base_url:
            raise PipelineApiError(
                "GNT_PIPELINE_URL is missing",
                public_message="尚未配置罕见病分析服务地址。",
                code="pipeline_not_configured",
            )
        return cls(
            base_url=base_url,
            api_key=os.getenv("GNT_PIPELINE_API_KEY", "").strip() or None,
            timeout_seconds=float(os.getenv("GNT_PIPELINE_HTTP_TIMEOUT_SECONDS", "60")),
            transient_retries=max(0, int(os.getenv("GNT_PIPELINE_TRANSIENT_RETRIES", "3"))),
            max_decompressed_upload_bytes=max(
                1,
                int(
                    os.getenv(
                        "GNT_PIPELINE_MAX_DECOMPRESSED_UPLOAD_BYTES",
                        "2147483648",
                    )
                ),
            ),
        )


class PipelineClient:
    def __init__(self, config: PipelineClientConfig, sleep_fn=time.sleep):
        self.config = config
        self.sleep_fn = sleep_fn

    def submit(
        self,
        fields: Dict[str, str],
        uploads: List[ResolvedUpload],
        request_id: str,
    ) -> str:
        httpx = _httpx()
        headers = self._headers()
        headers["X-GNT-Request-ID"] = request_id
        try:
            with ExitStack() as stack:
                files = {}
                for upload in uploads:
                    filename, handle, content_type = self._prepare_upload(
                        stack,
                        upload,
                    )
                    files[upload.role] = (
                        filename,
                        handle,
                        content_type,
                    )
                response = httpx.post(
                    self._url("pipeline/run"),
                    data=fields,
                    files=files,
                    headers=headers,
                    timeout=self.config.timeout_seconds,
                )
            data = self._json(response)
        except PipelineApiError:
            raise
        except Exception as exc:
            raise PipelineApiError("Pipeline submit failed") from exc
        task_id = str(data.get("task_id") or "").strip()
        if not task_id:
            raise PipelineApiError("Pipeline response did not include task_id")
        return task_id

    def get_health(self) -> Dict[str, Any]:
        return self._retry_json("GET", self._url("health"))

    def _prepare_upload(self, stack: ExitStack, upload: ResolvedUpload):
        """Return a server-compatible multipart file.

        The current Pipeline server normalizes every uploaded VCF to
        ``input.vcf`` before validation. If compressed BGZF/gzip bytes are sent,
        that validator opens them as UTF-8 text and fails on the gzip magic
        byte. Keep accepting ``.vcf.gz`` in Hermes, but transparently stream it
        into a short-lived spooled file and submit an ordinary ``.vcf``.

        ``SpooledTemporaryFile`` is closed (and any anonymous spill file is
        removed) by the surrounding ExitStack immediately after the HTTP
        request. No decompressed patient file is retained by the plugin.
        """

        source = stack.enter_context(upload.path.open("rb"))
        if source.read(2) != _GZIP_MAGIC:
            source.seek(0)
            return upload.filename, source, "text/plain"

        source.seek(0)
        prepared = stack.enter_context(
            tempfile.SpooledTemporaryFile(
                max_size=_SPOOLED_MEMORY_BYTES,
                mode="w+b",
            )
        )
        expanded_bytes = 0
        try:
            with gzip.GzipFile(fileobj=source, mode="rb") as decompressed:
                while True:
                    chunk = decompressed.read(_UPLOAD_COPY_CHUNK_BYTES)
                    if not chunk:
                        break
                    expanded_bytes += len(chunk)
                    if expanded_bytes > self.config.max_decompressed_upload_bytes:
                        raise PipelineApiError(
                            "Decompressed VCF exceeds configured upload limit",
                            public_message="VCF 解压后的大小超过允许上限，未提交分析。",
                            code="decompressed_vcf_too_large",
                        )
                    prepared.write(chunk)
        except PipelineApiError:
            raise
        except (EOFError, OSError) as exc:
            raise PipelineApiError(
                "Compressed VCF could not be decompressed",
                public_message="VCF 压缩文件无法解压，未提交分析。",
                code="invalid_compressed_vcf",
            ) from exc

        prepared.seek(0)
        return _plain_vcf_filename(upload.filename, upload.path), prepared, "text/plain"

    def get_task(self, task_id: str) -> Dict[str, Any]:
        return self._retry_json("GET", self._url("pipeline/task/" + quote(task_id, safe="")))

    def retry_modules(self, task_id: str, modules: List[str]) -> Dict[str, Any]:
        url = self._url(
            "pipeline/task/" + quote(task_id, safe="") + "/retry"
        )
        try:
            return self._retry_json(
                "POST",
                url,
                json_body={"modules": modules},
            )
        except PipelineApiError as exc:
            if "HTTP 404" in str(exc) or "HTTP 405" in str(exc):
                raise PipelineApiError(
                    "Pipeline module retry endpoint is unavailable",
                    public_message=(
                        "当前 Pipeline 服务器尚未部署失败模块重试接口；"
                        "核心结果仍可查看，请管理员先升级 9809 服务。"
                    ),
                    code="module_retry_not_supported",
                ) from exc
            raise

    def cancel(self, task_id: str) -> None:
        try:
            self._retry_json("DELETE", self._url("pipeline/task/" + quote(task_id, safe="")))
        except PipelineApiError:
            # Cancellation is best effort and must not hide the primary error.
            return

    def _retry_json(
        self,
        method: str,
        url: str,
        json_body: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        httpx = _httpx()
        last_error = None
        for attempt in range(self.config.transient_retries + 1):
            try:
                response = httpx.request(
                    method,
                    url,
                    headers=self._headers(),
                    json=json_body,
                    timeout=self.config.timeout_seconds,
                )
                if response.status_code in {502, 503, 504}:
                    raise PipelineApiError("Transient upstream status")
                return self._json(response)
            except PipelineApiError as exc:
                last_error = exc
            except Exception as exc:
                last_error = PipelineApiError("Pipeline request failed")
                last_error.__cause__ = exc
            if attempt < self.config.transient_retries:
                self.sleep_fn(min(0.5 * (2**attempt), 4.0))
        raise last_error or PipelineApiError("Pipeline request failed")

    def _json(self, response) -> Dict[str, Any]:
        if response.status_code < 200 or response.status_code >= 300:
            raise PipelineApiError("Pipeline returned HTTP %s" % response.status_code)
        try:
            data = response.json()
        except Exception as exc:
            raise PipelineApiError("Pipeline returned invalid JSON") from exc
        if not isinstance(data, dict):
            raise PipelineApiError("Pipeline returned a non-object response")
        return data

    def _url(self, suffix: str) -> str:
        base = self.config.base_url.rstrip("/")
        if base.endswith("/pipeline") and suffix.startswith("pipeline/"):
            suffix = suffix[len("pipeline/") :]
        return base + "/" + suffix.lstrip("/")

    def _headers(self) -> Dict[str, str]:
        headers = {"Accept": "application/json"}
        if self.config.api_key:
            headers["Authorization"] = "Bearer " + self.config.api_key
        return headers


def _httpx():
    try:
        import httpx

        return httpx
    except ImportError as exc:
        raise PipelineApiError(
            "httpx is not installed",
            public_message="GNT Pipeline 插件缺少 httpx 依赖，请管理员重新安装插件。",
            code="plugin_dependency_missing",
        ) from exc


def _plain_vcf_filename(filename: str, path: Path) -> str:
    lowered = filename.lower()
    if lowered.endswith(".vcf.gz"):
        return filename[:-3]
    if lowered.endswith(".gz"):
        return filename[:-3] + ".vcf"
    stem = path.stem or "input"
    return stem if stem.lower().endswith(".vcf") else stem + ".vcf"
