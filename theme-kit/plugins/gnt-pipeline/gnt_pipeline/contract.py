"""Versioned request contract and deterministic upstream mapping."""

from __future__ import annotations

import re
import hashlib
from dataclasses import dataclass
from enum import Enum
from typing import Any, Dict, List, Optional

from .errors import ContractError


class AnalysisMode(str, Enum):
    PHENOTYPE_ONLY = "phenotype_only"
    SINGLE = "single"
    FAMILY = "family"


class FileRole(str, Enum):
    VCF = "vcf"
    PROBAND = "proband_vcf"
    FATHER = "father_vcf"
    MOTHER = "mother_vcf"


class ReferenceGenome(str, Enum):
    AUTO = "auto"
    GRCH37 = "GRCh37"
    GRCH38 = "GRCh38"


@dataclass(frozen=True)
class WorkspaceFileRef:
    role: FileRole
    workspace_ref: str


@dataclass(frozen=True)
class PipelinePolicy:
    medreason_full: bool = True
    skip_medreason: bool = False
    skip_bioreason: bool = False
    skip_crossvalidation: bool = False

    def as_form_fields(self) -> Dict[str, str]:
        return {
            "medreason_full": _bool(self.medreason_full),
            "skip_medreason": _bool(self.skip_medreason),
            "skip_bioreason": _bool(self.skip_bioreason),
            "skip_crossvalidation": _bool(self.skip_crossvalidation),
        }


@dataclass(frozen=True)
class PipelineRequestV1:
    case_text: str
    analysis_mode: AnalysisMode
    files: List[WorkspaceFileRef]
    reference_genome: ReferenceGenome = ReferenceGenome.AUTO
    patient_id: Optional[str] = None
    policy: PipelinePolicy = PipelinePolicy()
    schema_version: str = "request-v1"

    @classmethod
    def from_tool_args(cls, args: Dict[str, Any]) -> "PipelineRequestV1":
        if not isinstance(args, dict):
            raise ContractError("Tool arguments must be an object")

        case_text = str(args.get("case_text") or "").strip()
        if not case_text:
            raise ContractError("case_text is required")
        if len(case_text) > 50000:
            raise ContractError("case_text exceeds 50000 characters")

        try:
            mode = AnalysisMode(str(args.get("analysis_mode") or ""))
        except ValueError as exc:
            raise ContractError("analysis_mode must be phenotype_only, single, or family") from exc

        try:
            genome = ReferenceGenome(str(args.get("reference_genome") or "auto"))
        except ValueError as exc:
            raise ContractError("reference_genome must be auto, GRCh37, or GRCh38") from exc

        raw_files = args.get("files")
        if not isinstance(raw_files, list):
            raise ContractError("files must be a list")
        files: List[WorkspaceFileRef] = []
        for item in raw_files:
            if not isinstance(item, dict):
                raise ContractError("Each file must be an object")
            try:
                role = FileRole(str(item.get("role") or ""))
            except ValueError as exc:
                raise ContractError("Unknown VCF file role") from exc
            ref = str(item.get("workspace_ref") or "").strip()
            if not ref:
                raise ContractError("workspace_ref is required")
            files.append(WorkspaceFileRef(role=role, workspace_ref=ref))

        _validate_roles(mode, files)

        patient_id = str(args.get("patient_id") or "").strip() or None
        if patient_id:
            if len(patient_id) > 128 or not re.fullmatch(r"[A-Za-z0-9._:-]+", patient_id):
                raise ContractError(
                    "patient_id must be a non-identifying ASCII token of at most 128 characters"
                )

        return cls(
            case_text=case_text,
            analysis_mode=mode,
            files=files,
            reference_genome=genome,
            patient_id=patient_id,
        )

    def form_fields(self) -> Dict[str, str]:
        fields = {
            "case_text": self.case_text,
            "family_mode": _bool(self.analysis_mode is AnalysisMode.FAMILY),
        }
        if self.reference_genome is ReferenceGenome.GRCH37:
            fields["reference_genome"] = "hg19"
        elif self.reference_genome is ReferenceGenome.GRCH38:
            fields["reference_genome"] = "hg38"
        if self.patient_id:
            fields["patient_id"] = self.patient_id
        fields.update(self.policy.as_form_fields())
        return fields

    def audit_dict(self) -> Dict[str, Any]:
        """Data-minimized durable metadata; excludes case text and file paths."""
        return {
            "schema_version": self.schema_version,
            "case_text_sha256": hashlib.sha256(self.case_text.encode("utf-8")).hexdigest(),
            "case_text_length": len(self.case_text),
            "analysis_mode": self.analysis_mode.value,
            "file_roles": sorted(item.role.value for item in self.files),
            "reference_genome": self.reference_genome.value,
            "patient_id": self.patient_id,
            "policy": self.policy.as_form_fields(),
        }


def _bool(value: bool) -> str:
    return "true" if value else "false"


def _validate_roles(mode: AnalysisMode, files: List[WorkspaceFileRef]) -> None:
    roles = [item.role for item in files]
    if len(set(roles)) != len(roles):
        raise ContractError("VCF file roles must be unique")
    if mode is AnalysisMode.PHENOTYPE_ONLY:
        if roles:
            raise ContractError("phenotype_only mode does not accept VCF files")
        return
    if mode is AnalysisMode.SINGLE:
        if roles != [FileRole.VCF]:
            raise ContractError("single mode requires exactly one file with role vcf")
        return
    required = {FileRole.PROBAND, FileRole.FATHER, FileRole.MOTHER}
    if set(roles) != required or len(roles) != 3:
        raise ContractError(
            "family mode requires proband_vcf, father_vcf, and mother_vcf"
        )
