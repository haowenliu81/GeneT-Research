"""Workspace-safe attachment resolution and multipart input construction."""

from __future__ import annotations

import gzip
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Tuple

from .contract import PipelineRequestV1
from .errors import WorkspaceFileError


@dataclass(frozen=True)
class ResolvedUpload:
    role: str
    path: Path
    filename: str
    size: int


class PipelineRequestAdapter:
    def __init__(self, max_upload_bytes: int, verify_vcf_header: bool = True):
        self.max_upload_bytes = max_upload_bytes
        self.verify_vcf_header = verify_vcf_header

    def build(
        self, request: PipelineRequestV1, workspace_root: Path
    ) -> Tuple[Dict[str, str], List[ResolvedUpload]]:
        root = workspace_root.expanduser().resolve(strict=True)
        if not root.is_dir():
            raise WorkspaceFileError("Workspace root is not a directory")

        role_order = {"vcf": 0, "proband_vcf": 1, "father_vcf": 2, "mother_vcf": 3}
        uploads: List[ResolvedUpload] = []
        for file_ref in sorted(request.files, key=lambda item: role_order[item.role.value]):
            path = self._resolve_file(root, file_ref.workspace_ref)
            size = path.stat().st_size
            if size <= 0:
                raise WorkspaceFileError("VCF file is empty")
            if size > self.max_upload_bytes:
                raise WorkspaceFileError("VCF file exceeds the configured upload limit")
            if self.verify_vcf_header:
                self._verify_header(path)
            uploads.append(
                ResolvedUpload(
                    role=file_ref.role.value,
                    path=path,
                    filename=path.name,
                    size=size,
                )
            )
        return request.form_fields(), uploads

    def _resolve_file(self, root: Path, workspace_ref: str) -> Path:
        ref = _unwrap_workspace_ref(workspace_ref)
        candidate = Path(os.path.expanduser(ref))
        if not candidate.is_absolute():
            candidate = root / candidate
        try:
            resolved = candidate.resolve(strict=True)
            resolved.relative_to(root)
        except (FileNotFoundError, ValueError, OSError) as exc:
            raise WorkspaceFileError("File escapes or is missing from the workspace") from exc
        if not resolved.is_file():
            raise WorkspaceFileError("VCF path is not a regular file")
        lowered = resolved.name.lower()
        if not (lowered.endswith(".vcf") or lowered.endswith(".vcf.gz")):
            raise WorkspaceFileError("Only .vcf and .vcf.gz files are accepted")
        return resolved

    def _verify_header(self, path: Path) -> None:
        try:
            if path.name.lower().endswith(".vcf.gz"):
                with gzip.open(str(path), "rt", encoding="utf-8", errors="replace") as handle:
                    prefix = handle.read(65536)
            else:
                with path.open("rt", encoding="utf-8", errors="replace") as handle:
                    prefix = handle.read(65536)
        except (OSError, EOFError) as exc:
            raise WorkspaceFileError("VCF file cannot be read or decompressed") from exc
        if "##fileformat=VCF" not in prefix or "#CHROM" not in prefix:
            raise WorkspaceFileError("VCF header is missing fileformat or #CHROM")


def _unwrap_workspace_ref(value: str) -> str:
    ref = value.strip()
    if ref.startswith("@file:"):
        ref = ref[len("@file:") :]
    elif ref.startswith("file://"):
        # Hermes should normally provide workspace paths. Supporting file://
        # here remains safe because the resolved path is still confined below.
        ref = ref[len("file://") :]
    ref = ref.strip()
    if len(ref) >= 2 and ref[0] == ref[-1] and ref[0] in {"`", '"', "'"}:
        ref = ref[1:-1]
    return ref.strip()
