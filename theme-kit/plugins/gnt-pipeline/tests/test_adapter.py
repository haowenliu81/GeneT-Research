from pathlib import Path

import pytest

from gnt_pipeline.adapter import PipelineRequestAdapter, _unwrap_workspace_ref
from gnt_pipeline.errors import WorkspaceFileError


def _valid_vcf(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "##fileformat=VCFv4.2\n"
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
        "1\t101\t.\tA\tG\t.\tPASS\t.\n",
        encoding="utf-8",
    )


@pytest.mark.parametrize(
    ("workspace_ref", "expected"),
    [
        ("@file:.hermes/desktop-attachments/sample.vcf", ".hermes/desktop-attachments/sample.vcf"),
        (
            "@file:`.hermes/desktop-attachments/patient sample.vcf`",
            ".hermes/desktop-attachments/patient sample.vcf",
        ),
        (
            '@file:".hermes/desktop-attachments/patient sample.vcf"',
            ".hermes/desktop-attachments/patient sample.vcf",
        ),
        (
            "@file:'.hermes/desktop-attachments/patient sample.vcf'",
            ".hermes/desktop-attachments/patient sample.vcf",
        ),
    ],
)
def test_unwrap_workspace_ref_removes_prefix_before_balanced_quotes(
    workspace_ref: str, expected: str
) -> None:
    assert _unwrap_workspace_ref(workspace_ref) == expected


def test_resolve_file_accepts_backtick_quoted_attachment_with_spaces(
    tmp_path: Path,
) -> None:
    path = tmp_path / ".hermes" / "desktop-attachments" / "patient sample.vcf"
    _valid_vcf(path)
    adapter = PipelineRequestAdapter(max_upload_bytes=1024 * 1024)

    resolved = adapter._resolve_file(
        tmp_path,
        "@file:`.hermes/desktop-attachments/patient sample.vcf`",
    )

    assert resolved == path.resolve()


def test_resolve_file_still_rejects_paths_outside_workspace(tmp_path: Path) -> None:
    outside = tmp_path.parent / "outside-patient.vcf"
    _valid_vcf(outside)
    adapter = PipelineRequestAdapter(max_upload_bytes=1024 * 1024)

    with pytest.raises(WorkspaceFileError):
        adapter._resolve_file(tmp_path, str(outside))
