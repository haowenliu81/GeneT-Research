# Hermes GNT Pipeline Plugin

Private Hermes adapter for deterministic rare-disease analysis. It turns a
validated case description plus VCF attachments from the active Hermes
workspace into calls to the existing GNT Pipeline API, persists task state in
SQLite, and returns immediately after submission. Background polling updates
the same durable task until a terminal result is available.

**Primary Agent interface:** the in-repo skill
`skills/research/genet` (`GeneT`, slash `/genet`). The skill tells the Agent
when/how to call `gnt_pipeline_diagnose`; this Plugin owns validation, HTTP,
polling, and SQLite. Desktop Composer may offer a **GeneT Skill** shortcut that
inserts `/genet`; there is no separate diagnosis form.

This repository is intentionally UI-independent. The same task store and API
adapter can be consumed by Hermes Desktop, Hermes Dashboard, or another
internal client.

## Phase 1 scope

- Versioned `request-v1`, `task-v1`, and `tool-result-v1` contracts.
- Strict single-sample and trio/family request validation.
- Phenotype-only runs when the user has no VCF attachment.
- Workspace-confined VCF resolution and lightweight VCF header validation.
- Deterministic multipart request construction for `/pipeline/run`.
- Durable SQLite task state with WAL enabled.
- `partial_success` results when optional inference modules fail but the
  candidates, graph, or other upstream outputs remain usable.
- Compact result normalization so large graph payloads are not injected into
  the model context.
- Background polling with restart recovery for non-terminal tasks.
- Targeted failed-module retry through the optional upstream retry endpoint.
- Hermes tool registration as `gnt_pipeline_diagnose`.
- Dashboard API for task recovery, durable full results, and module retry.

The plugin is a research support tool. Its output must not be presented as a
clinical diagnosis or used as a substitute for qualified clinical review.

## Configuration

Copy `.env.example` into the environment used to launch Hermes and configure:

```bash
GNT_PIPELINE_URL=http://10.49.35.235:9809
GNT_PIPELINE_API_KEY=replace-me-if-the-server-requires-auth
```

`GNT_PIPELINE_URL` is the server origin, not the full `/pipeline/run` URL.

Optional variables:

- `GNT_PIPELINE_STATE_DB`: SQLite file. Defaults to
  `$HERMES_HOME/gnt-pipeline/tasks.db`, or
  `~/.hermes/gnt-pipeline/tasks.db` when `HERMES_HOME` is unset.
- `GNT_PIPELINE_POLL_SECONDS`: poll interval, default `2`.
- `GNT_PIPELINE_MAX_RUNTIME_SECONDS`: maximum run time, default `7200`.
- `GNT_PIPELINE_MAX_UPLOAD_BYTES`: maximum size of each VCF, default 2 GiB.
- `GNT_PIPELINE_MAX_DECOMPRESSED_UPLOAD_BYTES`: maximum expanded size of a
  `.vcf.gz`/BGZF upload, default 2 GiB. Compressed VCFs are streamed into an
  anonymous temporary file and submitted as plain `.vcf` for compatibility
  with Pipeline servers that normalize uploads to `input.vcf`.
- `GNT_PIPELINE_WORKSPACE_ROOT`: fallback workspace root for non-Hermes tests.
- `GNT_PIPELINE_VERIFY_VCF_HEADER`: set to `0` to disable header validation.

## Install into Hermes

During development, symlink or copy this directory to:

```text
~/.hermes/plugins/gnt-pipeline
```

Then add `gnt-pipeline` to `plugins.enabled` in the active Hermes
`config.yaml`, and restart the Agent/Desktop backend. Hermes discovers the
root `plugin.yaml` and calls `register()` from the root `__init__.py`.

The Dashboard API is mounted at:

```text
/api/plugins/gnt-pipeline/health
/api/plugins/gnt-pipeline/tasks/by-tool-call/{tool_call_id}
/api/plugins/gnt-pipeline/tasks/by-tool-call/{tool_call_id}/result
/api/plugins/gnt-pipeline/tasks/by-tool-call/{tool_call_id}/retry
/api/plugins/gnt-pipeline/tasks/by-pipeline-id/{pipeline_task_id}
```

Task snapshots intentionally omit the original case text and local file paths.
At a terminal state the adapter stores both the compact Agent contract and the
full upstream task locally. The authenticated `/result` route serves that
durable local payload, so a completed visualization does not depend on a
second remote request. Rows created before v0.1.1 fall back to their truthful
compact result and remain renderable after migration.

The retry route accepts `{"modules":["medreason"]}`. It reuses the upstream
task ID and stored server-side artifacts, so patient VCFs are not uploaded a
second time. A server that has not yet deployed
`POST /pipeline/task/{task_id}/retry` returns a bounded capability error while
the partial result remains visible.

## Agent tool contract

Example single-sample tool arguments:

```json
{
  "case_text": "患者主要表型与病史……",
  "analysis_mode": "single",
  "files": [
    {"role": "vcf", "workspace_ref": "uploads/proband.vcf.gz"}
  ],
  "reference_genome": "GRCh37",
  "patient_id": "case-001"
}
```

Example trio arguments:

```json
{
  "case_text": "先证者及家系信息……",
  "analysis_mode": "family",
  "files": [
    {"role": "proband_vcf", "workspace_ref": "uploads/proband.vcf.gz"},
    {"role": "father_vcf", "workspace_ref": "uploads/father.vcf.gz"},
    {"role": "mother_vcf", "workspace_ref": "uploads/mother.vcf.gz"}
  ],
  "reference_genome": "GRCh38"
}
```

Pipeline policy flags are deliberately not exposed to the Agent. The v1
adapter owns their fixed values and adds them using deterministic code.

`reference_genome=auto` omits the upstream field and lets the Pipeline inspect
the VCF header. Explicit `GRCh37` and `GRCh38` are mapped to the Pipeline's
actual `hg19` and `hg38` wire values.

## Tests

Run tests from this plugin directory with the repository's Python environment:

```bash
../../../.venv/bin/python -m pytest -q --confcutdir=tests tests
```

No live Pipeline service is required; the service tests use a fake client.

## Build and install a package

Create the standalone server/Desktop plugin archive:

```bash
python3 scripts/build_package.py
```

This writes `dist/gnt-pipeline-0.2.1.zip`. After extracting it, install with:

```bash
python3 scripts/install_plugin.py
```

The installer uses `~/.hermes/plugins/gnt-pipeline` by default. If an existing
installation is present, `--force` first moves it to a timestamped backup; it
does not delete the old copy. Enabling the plugin in Hermes configuration is
kept as an explicit administrator action.

## Current integration boundary

The companion Biomedical Research Desktop patch forwards `tool_call_id`,
`turn_id`, and `api_request_id` into plugin handlers. `GntPipelineTool` uses
that stable correlation key to recover progress and results after refresh.
The plugin still creates a durable fallback ID when it is installed against an
older, unpatched Hermes core, but exact Desktop-card recovery then cannot be
guaranteed.
