# Hermes Canvas Artifact Plugin

This UI-independent Hermes Plugin owns the lifecycle of Agent-authored
`.canvas.tsx` artifacts. It constrains output to the active workspace,
validates temporary source with Hermes' restricted Canvas compiler, and
applies the Canvas v0.3 visual-contract profile, and publishes only successfully
compiled content with version and SHA-256 metadata.

Install on a Desktop profile or Agent API/Dashboard host:

```bash
python3 scripts/install_plugin.py \
  --hermes-home /path/to/hermes-data \
  --force \
  --enable
```

The standard compiler source location is
`<hermes-home>/hermes-agent`. Set `HERMES_SOURCE_ROOT` when Hermes is checked
out elsewhere. Node.js and the locked root workspace dependencies are required;
Electron does not need to be running.

The registered `canvas_artifact` tool supports:

- `create` — idempotently creates a named artifact and rejects a conflicting
  existing file;
- `update` — updates an existing artifact, optionally guarded by
  `expected_source_hash`;
- `validate` — compiles source without publishing it.

All results use the `canvas-artifact-result-v1` JSON contract and include
structured compiler issues when validation fails. Successful validation also
returns `validation.quality` with the `canvas-visual-v0.3.1` profile and
non-blocking visual-contract warnings.
