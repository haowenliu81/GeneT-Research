"""Convert large upstream results into a bounded Agent/UI contract."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List


CLINICAL_NOTICE = "研究用途结果，不构成临床诊断；患者处置需由具备资质的专业人员复核。"


def normalize_done_task(task: Dict[str, Any], pipeline_task_id: str) -> Dict[str, Any]:
    result = task.get("result") if isinstance(task.get("result"), dict) else task
    ir = _dict(result.get("ir"))
    graph = _dict(result.get("graph"))
    nodes = graph.get("nodes") if isinstance(graph.get("nodes"), dict) else {}
    edges = graph.get("edges") if isinstance(graph.get("edges"), list) else []

    modules = {}
    failed_modules: List[str] = []
    retryable_modules: List[str] = []
    module_warnings: List[str] = []
    for key in ("medreason", "bioreason", "crossvalidation"):
        module = _dict(result.get(key))
        module_status = (_short(module.get("status"), 64) or "unknown").lower()
        module_message = _short(
            module.get("error")
            or module.get("message")
            or module.get("reason")
            or module.get("detail"),
            500,
        )
        retryable = module.get("retryable") is True
        error_code = _short(module.get("error_code") or module.get("code"), 120)
        modules[key] = {
            "status": module_status,
            "mode": _short(module.get("mode"), 64),
            "variant_count": _number(module.get("variant_count")),
            "gene_count": _number(module.get("gene_count")),
            "message": module_message,
            "error_code": error_code,
            "retryable": retryable,
        }
        if module_status in {"error", "failed", "timeout"} or (
            module_status == "skipped"
            and (module_message is not None or error_code is not None or retryable)
        ):
            failed_modules.append(key)
            if retryable:
                retryable_modules.append(key)
            module_warnings.append(
                f"{key}: {module_message or '模块运行失败，但不影响已生成的上游结果'}"
            )

    phenotypes = ir.get("phenotypes") if isinstance(ir.get("phenotypes"), list) else []
    # The v0.1 API example places output_files beside result, while some
    # implementations place it inside result. Accept both without changing the
    # normalized contract.
    output_files = _dict(result.get("output_files") or task.get("output_files"))

    aggregate_status = "partial_success" if failed_modules else "done"

    return {
        "schema_version": "tool-result-v1",
        "status": aggregate_status,
        "aggregate_status": aggregate_status,
        "pipeline_task_id": pipeline_task_id,
        "patient": {
            "patient_id": _short(result.get("patient_id"), 128),
            "phenotypes": [_short(item, 64) for item in phenotypes[:64] if _short(item, 64)],
        },
        "summary": {
            "graph_node_count": len(nodes),
            "graph_edge_count": len(edges),
            "candidate_variants": _candidate_variants(nodes),
            "modules": modules,
            "failed_modules": failed_modules,
        },
        "artifacts": [
            {"key": str(key)[:64], "filename": Path(str(value)).name[:255]}
            for key, value in sorted(output_files.items())
            if value
        ][:64],
        "warnings": module_warnings,
        # A deterministic environment/configuration failure (for example a
        # missing Python package) is not user-retryable. Only expose the retry
        # action when the upstream module explicitly marks itself retryable.
        "retryable_modules": retryable_modules,
        "full_result_available": True,
        "clinical_notice": CLINICAL_NOTICE,
        "agent_instruction": (
            "请基于以上结构化结果解释主要发现、证据局限和后续科研建议；"
            + (
                "部分推理模块运行异常，必须明确区分已完成结果与缺失证据，不要把模块失败解释为阴性结果；"
                if failed_modules
                else ""
            )
            + "不要把研究结果表述为确定的临床诊断。"
        ),
    }


def normalize_failure_task(task: Dict[str, Any], pipeline_task_id: str) -> Dict[str, Any]:
    message = _short(task.get("error") or task.get("message"), 500) or "Pipeline task failed"
    return {
        "schema_version": "tool-result-v1",
        "status": "error",
        "pipeline_task_id": pipeline_task_id,
        "error": {"code": "pipeline_task_failed", "message": message},
        "clinical_notice": CLINICAL_NOTICE,
    }


def _candidate_variants(nodes: Dict[str, Any]) -> List[Dict[str, Any]]:
    candidates = []
    for node_id, raw in nodes.items():
        node = _dict(raw)
        node_type = str(node.get("type") or "").lower()
        if "variant" not in node_type:
            continue
        props = _dict(node.get("properties") or node.get("props"))
        g37 = _dict(props.get("genomics_37") or props.get("GRCh37"))
        gene = props.get("gene_symbol") or g37.get("Symbol") or g37.get("Gene")
        classification = (
            props.get("clinical_significance")
            or props.get("classification")
            or g37.get("CLNSIG")
        )
        candidates.append(
            {
                "id": _short(node_id, 160),
                "label": _short(node.get("label") or props.get("hgvs"), 200),
                "gene": _short(gene, 64),
                "classification": _short(classification, 120),
            }
        )
        if len(candidates) >= 10:
            break
    return candidates


def _dict(value: Any) -> Dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _short(value: Any, limit: int):
    if value is None:
        return None
    text = str(value).strip()
    return text[:limit] if text else None


def _number(value: Any):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None
