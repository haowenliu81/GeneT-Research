# 9809 MedReason dependency and resilience patch

The failed task `7b9196ac4a44` proves that the Python interpreter running the
9809 service cannot import `langchain_openai`. This patch must be applied to
that exact runtime, not to the Hermes Desktop Python environment.

## Deploy

From the GntAgent server directory, using the same interpreter referenced by
`restart_9809.sh`:

```bash
SERVER_PYTHON=/path/to/the/9809/venv/bin/python
"$SERVER_PYTHON" -m pip install -r requirements-medreason.in
"$SERVER_PYTHON" medreason_preflight.py
./restart_9809.sh
"$SERVER_PYTHON" medreason_preflight.py
```

Before restarting, compile `requirements-medreason.in` into the server's
normal locked requirements file so a future deployment cannot silently drop
the package.

## Server behavior changes

1. Add `dependency_status()` to `/health`, under a `modules` property.
2. Run the preflight at process startup. Production should fail startup when a
   required MedReason dependency is missing.
3. Treat optional module import/runtime failures as module-level
   `skipped`/`error` results. Missing packages and deterministic configuration
   failures must use `retryable: false`; only transient runtime failures that
   can succeed without an administrator changing the environment may use
   `retryable: true`. Keep the overall Pipeline task `done` when IR, VCF
   annotation, graph, or candidate variants are still usable.
4. Implement:

   `POST /pipeline/task/{task_id}/retry`

   Body:

   ```json
   {"modules":["medreason"]}
   ```

   The endpoint must reuse the task's existing isolated inputs and upstream
   artifacts. It must not require Hermes to upload the patient VCF again.
   When MedReason is retried successfully, rerun CrossValidation if its prior
   status was `skipped` because MedReason had no output. Return the same
   `task_id` or a replacement `task_id`.

The Hermes plugin already calls this endpoint defensively. Until the endpoint
is deployed, the UI keeps the partial result visible and reports that
module-level retry is unavailable instead of restarting the whole analysis.
