from gnt_pipeline.normalizer import normalize_done_task


def _task_with_medreason(*, retryable: bool | None) -> dict:
    medreason = {
        "status": "error",
        "message": "No module named 'langchain_openai'",
    }
    if retryable is not None:
        medreason["retryable"] = retryable

    return {
        "result": {
            "patient_id": "patient_001",
            "ir": {"phenotypes": ["HP:0003323"]},
            "graph": {"nodes": {}, "edges": []},
            "medreason": medreason,
            "bioreason": {"status": "ok"},
            "crossvalidation": {
                "status": "skipped",
                "message": "no medreason final_output",
            },
        }
    }


def test_environment_failure_is_partial_but_not_user_retryable() -> None:
    result = normalize_done_task(
        _task_with_medreason(retryable=None),
        "pipeline-task-1",
    )

    assert result["status"] == "partial_success"
    assert result["summary"]["failed_modules"] == [
        "medreason",
        "crossvalidation",
    ]
    assert result["retryable_modules"] == []
    assert result["summary"]["modules"]["medreason"]["retryable"] is False


def test_upstream_explicit_retryable_flag_exposes_module_retry() -> None:
    result = normalize_done_task(
        _task_with_medreason(retryable=True),
        "pipeline-task-2",
    )

    assert result["status"] == "partial_success"
    assert result["retryable_modules"] == ["medreason"]
    assert result["summary"]["modules"]["medreason"]["retryable"] is True
