---
name: GeneT
description: "Use when the user asks for GeneT / rare-disease Pipeline analysis, /genet, phenotype-only HPO extraction, single-sample VCF, or Trio (proband/father/mother) diagnosis research. Call gnt_pipeline_diagnose once with workspace-scoped file refs; never build the remote HTTP request yourself."
version: 1.1.0
author: Hermes Research
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [Research, Biomedical, Rare-Disease, GeneT, GNT, VCF, Phenotype, Pipeline]
    category: research
    related_skills: [canvas]
---

# GeneT Rare-Disease Pipeline

Primary interface for the private GeneT (GNT) rare-disease research Pipeline.
Enable this skill from **Capabilities → Skills** (toggle on **GeneT**). Invoke
with `/genet`, the Composer **GeneT Skill** shortcut, or natural-language
rare-disease requests.

Execution stays in the `gnt-pipeline` Hermes Plugin tool `gnt_pipeline_diagnose`.
This skill defines *when* and *how* to call that tool; it does not contain API
URLs, multipart fields, or polling logic. There is no Composer diagnosis form —
collect case text and VCF attachments in the normal chat composer, then let this
skill drive the tool call.

## When to Use

- Skill **GeneT** is enabled under Capabilities → Skills
- User invokes `/genet` or clicks Composer **GeneT Skill**
- User asks for 罕见病诊断 / GeneT / GNT / rare-disease pipeline analysis
- User supplies case phenotype text and optionally `.vcf` / `.vcf.gz`
- User wants phenotype-only, single-sample, or Trio family analysis

Do **not** use for:

- General coding, literature search, or unrelated biomedical Q&A
- Constructing raw HTTP calls to the Pipeline host
- Clinical diagnosis claims or treatment decisions

## Prerequisites

1. Plugin `gnt-pipeline` installed and enabled (`plugins.enabled`).
2. `GNT_PIPELINE_URL` set in the Hermes environment (origin only, not `/pipeline/run`).
3. VCF attachments already staged into the **active session workspace** as
   `@file:` / workspace-relative refs. Never pass absolute host paths.

If the tool is missing, tell the user to enable the GNT Pipeline Plugin /
Biomedical Runtime. Do not fall back to `curl` or ad-hoc uploads.

## Workflow

1. **Classify the analysis mode** (completion: exactly one mode chosen):
   - `phenotype_only` — case text only, `files: []`
   - `single` — exactly one file with role `vcf`
   - `family` — exactly three files: `proband_vcf`, `father_vcf`, `mother_vcf`
2. **Confirm workspace refs** (completion: every required file has a stable
   workspace ref; no `..`, no symlink escape, no absolute path).
3. **Call `gnt_pipeline_diagnose` exactly once** with the JSON object from
   [request-contract.md](references/request-contract.md). Do not rewrite roles,
   invent missing VCFs, or change `reference_genome` mapping.
4. **Wait for durable task state.** The first return is often `queued` /
   non-terminal. The specialized Desktop card recovers by `tool_call_id`. Do
   not call the tool again for the same case unless the user explicitly asks
   for a new run or an allowed module retry.
5. **Interpret briefly after a terminal result** (completion: ≤6 Chinese
   bullets total):
   - 1–2 biological meaning
   - 1–2 evidence boundaries
   - 1–2 prioritized research next steps
   - One short research-only disclaimer
6. **Do not restate** the patient table, candidate variant table, graph counts,
   module-status table, artifact list, raw package names, or stack traces —
   those belong on the GeneT result card / Canvas.

## Modes quick reference

| Mode | `analysis_mode` | Files |
|---|---|---|
| 仅病例 | `phenotype_only` | none |
| 单样本 | `single` | one `vcf` |
| Trio 家系 | `family` | `proband_vcf` + `father_vcf` + `mother_vcf` |

`reference_genome`: `auto` | `GRCh37` | `GRCh38`. Pass through as-is; the
Plugin maps GRCh37→hg19 / GRCh38→hg38 for the remote API.

## Result statuses

| Status | Meaning | Agent action |
|---|---|---|
| `queued` / running | Async task in flight | Do not re-submit; let UI/plugin poll |
| `done` | Required modules finished | Short interpretation only |
| `partial_success` | Core outputs usable; optional module failed | Interpret available evidence; describe failed modules as unavailable software evidence, not patient/VCF failure |
| `error` | Core flow unavailable | Report public error + correlation id; no fabricated findings |

Only retry a module when the user asks and the Plugin/API marks the failure
`retryable: true`. Missing server dependencies are admin/environment errors.

## Security boundaries

- React / this skill must **not** assemble remote HTTP requests.
- Agent must **not** rewrite file identity or invent alternate paths.
- Plugin must **not** trust external absolute paths (enforced server-side).
- Never log or paste full case narratives into unrelated tools.
- Never present results as a clinical diagnosis.

## Common Pitfalls

1. **Calling the tool twice** after a `queued` response — wait for the durable
   terminal result instead.
2. **Passing absolute paths** — only workspace `@file:` refs are valid.
3. **Wrong trio roles** — family mode requires one each of proband/father/mother.
4. **Dumping the full structured card into chat** — interpret briefly; UI owns
   the tables and graph.
5. **Using terminal/curl against `:9809`** — always go through
   `gnt_pipeline_diagnose`.

## Verification Checklist

- [ ] Mode and file roles match the table above
- [ ] Exactly one `gnt_pipeline_diagnose` call for the submission
- [ ] Arguments match `request-v1` (see references)
- [ ] No absolute paths / no hand-built Pipeline URL
- [ ] Post-result reply ≤6 bullets + one research disclaimer
- [ ] Failed optional modules described as unavailable evidence
