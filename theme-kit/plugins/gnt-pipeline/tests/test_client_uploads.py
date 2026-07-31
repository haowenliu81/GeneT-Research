from __future__ import annotations

import gzip
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from gnt_pipeline.adapter import ResolvedUpload
from gnt_pipeline.client import PipelineClient, PipelineClientConfig
from gnt_pipeline.errors import PipelineApiError


class _Response:
    status_code = 200

    def json(self):
        return {"task_id": "task-123"}


class _CapturingHttpx:
    def __init__(self):
        self.uploads = {}

    def post(self, _url, *, data, files, headers, timeout):
        self.data = data
        self.headers = headers
        self.timeout = timeout
        for role, (filename, handle, content_type) in files.items():
            self.uploads[role] = {
                "filename": filename,
                "content_type": content_type,
                "body": handle.read(),
            }
        return _Response()


class PipelineClientUploadTests(unittest.TestCase):
    def _client(self, max_expanded=1024 * 1024):
        return PipelineClient(
            PipelineClientConfig(
                base_url="http://pipeline.test",
                max_decompressed_upload_bytes=max_expanded,
            )
        )

    def test_plain_vcf_is_submitted_without_transcoding(self):
        body = b"##fileformat=VCFv4.2\n#CHROM\tPOS\n1\t1\n"
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sample.vcf"
            path.write_bytes(body)
            upload = ResolvedUpload("vcf", path, path.name, len(body))
            httpx = _CapturingHttpx()

            with patch("gnt_pipeline.client._httpx", return_value=httpx):
                task_id = self._client().submit({}, [upload], "call-1")

        self.assertEqual(task_id, "task-123")
        self.assertEqual(httpx.uploads["vcf"]["filename"], "sample.vcf")
        self.assertEqual(httpx.uploads["vcf"]["content_type"], "text/plain")
        self.assertEqual(httpx.uploads["vcf"]["body"], body)

    def test_bgzf_compatible_gzip_is_submitted_as_plain_vcf(self):
        body = b"##fileformat=VCFv4.2\n#CHROM\tPOS\n1\t1\n"
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sample.vcf.gz"
            path.write_bytes(gzip.compress(body))
            upload = ResolvedUpload("vcf", path, path.name, path.stat().st_size)
            httpx = _CapturingHttpx()

            with patch("gnt_pipeline.client._httpx", return_value=httpx):
                self._client().submit({}, [upload], "call-2")

        self.assertEqual(httpx.uploads["vcf"]["filename"], "sample.vcf")
        self.assertEqual(httpx.uploads["vcf"]["content_type"], "text/plain")
        self.assertEqual(httpx.uploads["vcf"]["body"], body)

    def test_expanded_vcf_limit_is_enforced_before_submit(self):
        body = b"x" * 1025
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sample.vcf.gz"
            path.write_bytes(gzip.compress(body))
            upload = ResolvedUpload("vcf", path, path.name, path.stat().st_size)
            httpx = _CapturingHttpx()

            with patch("gnt_pipeline.client._httpx", return_value=httpx):
                with self.assertRaises(PipelineApiError) as raised:
                    self._client(max_expanded=1024).submit({}, [upload], "call-3")

        self.assertEqual(raised.exception.code, "decompressed_vcf_too_large")
        self.assertFalse(hasattr(httpx, "data"))


if __name__ == "__main__":
    unittest.main()
