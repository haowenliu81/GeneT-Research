# GNT Pipeline request-v1 contract

Pass this object as the **arguments** to `gnt_pipeline_diagnose`. Do not wrap it
in an extra envelope when calling the tool directly.

## Shape

```json
{
  "case_text": "患者表型、病史与家系信息……",
  "analysis_mode": "phenotype_only | single | family",
  "files": [
    {
      "role": "vcf | proband_vcf | father_vcf | mother_vcf",
      "workspace_ref": "@file:.hermes/uploads/example.vcf.gz"
    }
  ],
  "reference_genome": "auto | GRCh37 | GRCh38",
  "patient_id": "optional-non-identifying-token"
}
```

## Rules

| Field | Rule |
|---|---|
| `case_text` | Required, 1–50000 chars, user-authored case narrative |
| `analysis_mode` | Required enum |
| `files` | Required array; length 0 / 1 / 3 by mode |
| `workspace_ref` | Workspace-relative path or Hermes `@file:` ref only |
| `reference_genome` | Default `auto` if omitted by caller; prefer explicit |
| `patient_id` | Optional ASCII token `[A-Za-z0-9._:-]+`, ≤128 chars |

### Mode ↔ files

- `phenotype_only` → `files` must be `[]`
- `single` → exactly one item with `role: "vcf"`
- `family` → exactly three items with roles `proband_vcf`, `father_vcf`,
  `mother_vcf` (each once)

### Example: single sample

```json
{
  "case_text": "进行性肌无力，儿童起病……",
  "analysis_mode": "single",
  "files": [
    {
      "role": "vcf",
      "workspace_ref": "@file:.hermes/uploads/sample.vcf.gz"
    }
  ],
  "reference_genome": "GRCh38"
}
```

### Example: phenotype only

```json
{
  "case_text": "发育迟缓，癫痫发作……",
  "analysis_mode": "phenotype_only",
  "files": [],
  "reference_genome": "auto"
}
```

## Desktop transport envelope (optional)

When Desktop Composer submits a structured run, the gateway may receive:

```text
<HERMES_GNT_PIPELINE_REQUEST schema="request-v1" skill="GeneT">
...
{request-v1 JSON}
...
</HERMES_GNT_PIPELINE_REQUEST>
```

That marker is an internal transport for deterministic pre-LLM dispatch. The
JSON inside is the same `request-v1` object. If you are already past a completed
`gnt_pipeline_diagnose` tool result for this turn, do **not** call the tool
again; follow the interpretation rules in `SKILL.md` (GeneT).
