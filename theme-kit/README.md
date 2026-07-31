# Hermes Biomedical Research Theme Kit

This kit turns Hermes Desktop into a biomedical research AI-agent workspace. The interaction model stays close to Codex: neutral surfaces, document-like transcripts, compact navigation, a large rounded composer, and restrained borders. Biomedical identity is limited to scientific blue/teal signals and research-oriented empty-state copy inspired by Biomni's general-purpose research-agent concept.

The patch is intentionally source-based. Editing `app.asar` directly would break Electron integrity metadata, be difficult to audit, and disappear on the next Hermes update.

## What changes

- Adds **Biomedical Research** as a built-in light/dark theme and makes it the default for profiles without a saved theme.
- Uses Codex-like neutral surface tokens (`#f9f9f9` / `#ffffff` in light mode and `#000000` / `#181818` / `#212121` in dark mode).
- Uses a restrained scientific accent derived from Biomni (`#2a7195` blue and `#41c4bc` teal).
- Removes the decorative statue backdrop while this theme is active.
- Increases transcript text to 14px, widens the sidebar, and uses the 8/10/12/16/20/24px radius family.
- Converts user turns from full-width cards to compact right-aligned bubbles.
- Replaces the promotional `HERMES AGENT` empty state with research-task prompts about evidence, datasets, protocols, hypotheses, and reproducibility.
- Adds an always-visible **Hermes Research / Biomedical AI Agent** product lockup with a DNA double-helix mark in the sidebar.
- Keeps the empty workspace deliberately focused: product identity, one research question, the Retrieve / Connect / Analyze / Reproduce workflow, and the composer—without promotional cards or preset-task clutter.
- Shows the agent workflow — Retrieve, Connect, Analyze, Reproduce — instead of presenting the product as a generic chat box.
- Uses a large Codex-like composer with a dedicated writing row above a quiet control row, 20px corners, and no explanatory label rows or decorative copy.
- Restyles Settings as a Codex-like workspace: a softly tinted navigation rail, clear selected state, centered readable content column, and rounded module surfaces on every settings page.
- Adds a single active-page heading to the Settings shell and removes redundant legacy headings while preserving real subsection labels.
- Turns ordinary assistant file references into Codex-like file chips. Markdown links and exact inline-code paths such as `report.md`, `output/report.md`, `~/analysis.ipynb`, and absolute paths open as right-rail file tabs.
- Replaces the workspace file tree with the focused file preview while any preview tab is open, then restores the tree automatically after the final preview tab closes. This avoids exposing or crowding the reading view with the user's entire local directory tree.
- Promotes successful `write_file`, `patch`, and `edit_file` outputs into a compact **Turn artifacts** footer after the assistant finishes. The footer is rebuilt from persisted tool calls after refresh, deduplicates resolved paths, ignores failed writes, and keeps every file previewable even when the model omits links from its final prose.
- Restyles the file-preview switcher as a compact Codex-like tab tray with rounded active tabs, file icons, full-path tooltips, visible per-file close actions, keyboard focus states, and horizontal overflow for larger artifact sets.
- Adds a compact **Preview** action to completed write/patch cards while preserving their inline diff and `+N/−N` statistics.
- Adds a dedicated **罕见病诊断** composer mode with phenotype-only, single-sample VCF, and trio workflows. Trio input is presented as three fixed, themed member slots — proband, father, and mother — with exactly one VCF per member, direct replacement/removal, duplicate-file prevention, and pre-submit validation.
- Replaces native-looking rare-disease form controls with DNA-blue/teal mode cards, custom segmented reference-genome controls, member identity badges, connection/readiness states, and focused warnings for unassigned or extra VCF files.
- Measures the actual chat-composer width and automatically reduces the rare-disease form to a one-line summary while Canvas or a file preview narrows the conversation. Detailed controls remain one click away, and trio member slots stack vertically instead of being squeezed into unreadable columns.
- Primary Agent path is the `gnt-pipeline` skill (`/gnt-pipeline`); Desktop Composer is a structured helper that emits a skill-tagged transport envelope.
- Builds a versioned, hidden Agent instruction only after Hermes has staged attachments into the active session workspace. The user's visible message remains clean while the gateway/Plugin path is constrained to one deterministic `gnt_pipeline_diagnose` tool call.
- Adds a specialized, neutral-surface **GntPipelineTool** card with persisted progress recovery, six analysis stages, phenotype and candidate-variant summaries, graph metrics, reasoning-module status, artifacts, and a research-use notice. Provisional stream events are merged into the one stable business call, so an incomplete placeholder cannot appear beside the real result or invent a single-VCF mode.
- Deterministically turns each completed GNT task into a Chinese **research Canvas** under the active workspace's `.hermes/canvases/` directory. The Canvas summarizes fixed sample identities, HPO terms, candidate variants, ACMG/clinical significance, graph metrics, MedReason/BioReason/cross-validation status, result artifacts, evidence limitations, and a safe follow-up action without asking the model to invent UI or missing evidence.
- Opens the result Canvas once on completion and keeps an **Open research Canvas** action on the durable task card. A per-tool marker prevents refreshes from reopening a Canvas the user closed; a missing file is regenerated on demand.
- Uses a dedicated hardened Electron writer that accepts only bounded `gnt-result-*.canvas.tsx` files inside `.hermes/canvases`, rejects symlink escapes, and never duplicates the raw case narrative into the generated artifact.
- Bundles the UI-independent `gnt-pipeline` Hermes Plugin/Adapter and forwards `tool_call_id`, `turn_id`, and `api_request_id` into plugin handlers so task cards can recover after refresh.
- Adds the MIT-licensed **Hermes Canvas** authoring surface (`@hermes/canvas`) and a `/canvas` skill for turning research results into durable interactive tables, charts, evidence maps, timelines, and biomedical review dashboards.
- Keeps expanded Skill instructions model-only: the transcript shows and persists the clean `/canvas …` command instead of exposing the internal `[IMPORTANT: …]` scaffold, including after refresh or session resume.
- Creates `.hermes/canvases/` before the first lookup, eliminating the misleading red missing-directory tool error on a user's first Canvas request.
- Requires every Agent-authored Canvas to pass the same bundled compiler used by Desktop before it is delivered. The Skill reports exact line/column diagnostics, revises invalid source, and never claims success from source inspection alone.
- Adds the UI-independent `canvas-artifact` Plugin and routes `/canvas` creation through its typed create/update/validate contract instead of asking the Agent to run terminal and file-write commands.
- Validates a temporary `.canvas.tsx` with Hermes' restricted compiler before publishing, rejects path and symlink escapes, records a SHA-256 source hash and monotonic version, supports optimistic update locking, and atomically replaces only successfully compiled source.
- Shows Canvas work in a dedicated **CanvasArtifactTool** card with operation state, structured compiler locations, version/hash provenance, a durable preview action, and refresh-safe artifact recovery.
- Automatically opens the first newly completed `.canvas.tsx` artifact in the right rail while preserving refresh-safe artifact chips. Existing completed turns do not unexpectedly reopen on relaunch.
- Preserves Canvas compiler failures across the Electron bridge, so an invalid artifact reports its actionable line/column errors instead of the generic “Could not open preview target” message.
- Opens `.canvas.tsx` links as interactive right-rail file tabs. Canvas state survives tab switches and relaunches; editing the source recompiles and reloads the preview without starting a separate development server.
- Runs generated Canvas code through a restricted TypeScript/TSX compiler contract, a network-denying Content Security Policy, a dedicated sandboxed WebView partition, and a preload bridge that exposes only validated Canvas actions.
- Supports explicit Canvas actions for opening a related file or preparing a clean follow-up chat draft. Canvas buttons never submit a message automatically.
- Collapses an expanded terminal on the Canvas closed-to-open edge to give the artifact its full reading height. If the user reopens the terminal while the same Canvas remains visible, Hermes respects that choice.
- Builds the Canvas Host, styles, and action preload into the packaged app, so teammates do not need this repository, a local web server, `npx`, or the upstream Cursor project at runtime.
- Recognizes common code, document, data, media, and biomedical research formats including FASTA/FASTQ, VCF, BAM/SAM, PDB/mmCIF, H5AD, DICOM, and notebooks.
- Keeps Electron's readable-file and sensitive-path validation authoritative; missing, unreadable, and protected paths are not converted into renderer-only previews.
- Leaves every existing Hermes theme visually unchanged.

## One-command install

Quit Hermes first, then run:

```bash
chmod +x install.sh uninstall.sh
./install.sh
```

The installer connects Desktop clients directly to the internal Pipeline at `http://10.49.35.235:9809`. Override it only when the API is moved:

```bash
./install.sh --pipeline-url http://10.49.35.235:9809
```

The installer defaults to `~/.hermes/hermes-agent`. For a different source checkout:

```bash
./install.sh --source /path/to/hermes-agent
```

The installer performs these guarded steps:

1. checks the Hermes source layout and required build tools;
2. refuses to run while Hermes is open;
3. verifies that the patch applies cleanly before changing anything;
4. backs up every touched source file under `.biomedical-theme-backups/<timestamp>`;
5. applies the patch;
6. installs and enables the bundled `canvas-artifact` and `gnt-pipeline` Plugins in `~/.hermes/plugins`, moves earlier copies to the non-discoverable `~/.hermes/plugin-backups/` directory, and stores `GNT_PIPELINE_URL` in `~/.hermes/.env`;
7. installs the locked `@hermes/canvas` workspace dependencies;
8. runs the full desktop TypeScript checks and production build;
9. repacks `Hermes.app` using Hermes' own Electron build pipeline;
10. applies a deterministic local ad-hoc integrity signature and verifies the complete app bundle.

Use `--skip-plugin` when only the visual theme and file-preview changes are wanted. The Pipeline API itself is not embedded in the macOS app; Desktop connects directly to the configured internal server and does not require a local Fable/GNT service or the `/Users/a8/Desktop/fable5/web` checkout. Restart the Agent API/gateway after changing plugin configuration.

## Server plugin package

The same backend adapter is available without any Desktop UI dependency at:

```text
plugins/gnt-pipeline-0.2.1.zip
```

Extract it on the Dashboard/Agent API host and run:

```bash
python3 scripts/install_plugin.py \
  --hermes-home /path/to/hermes-data \
  --pipeline-url https://pipeline.internal.example \
  --force \
  --enable
```

This keeps request validation, workspace-constrained VCF resolution, deterministic multipart construction, polling, normalization, and durable SQLite task state identical across Desktop and future Dashboard clients. Set `GNT_PIPELINE_API_KEY` separately in the protected Hermes environment when the private Pipeline requires authentication; the installer deliberately does not accept or print API keys.

Canvas artifact creation is separately available at:

```text
plugins/canvas-artifact-0.3.1.zip
```

Install it on an Agent API/Dashboard host with:

```bash
python3 scripts/install_plugin.py \
  --hermes-home /path/to/hermes-data \
  --force \
  --enable
```

Set `HERMES_SOURCE_ROOT` when the server does not use the standard
`<hermes-home>/hermes-agent` source layout. The host needs Node.js and the
locked Hermes workspace dependencies so the Plugin can invoke the same Canvas
compiler contract used by Desktop; no Electron window is required.

New profiles use the theme automatically. Existing profiles that previously saved another theme should choose **Settings → Appearance → Biomedical Research** once.

## Interactive Canvas

Type `/canvas` in Hermes Desktop and describe the visual artifact you want. The
`canvas_artifact` Plugin writes one versioned file under the active workspace
after compiler validation:

```text
.hermes/canvases/<name>.canvas.tsx
```

After successful compiler validation, a newly completed Canvas opens
automatically in the right rail. Its durable file chip remains available for
closing and reopening it later. A Canvas may use the
documented `@hermes/canvas` components and inline, already-validated data; it
cannot import arbitrary packages, access Node/Electron APIs, fetch network
resources, embed frames or scripts, or read other files at runtime. Buttons may
ask the host to open a specific file or prepare a follow-up prompt.

`apps/canvas/examples/rare-disease-evidence.canvas.tsx` is included as a
reference artifact. It demonstrates separate proband/father/mother VCF identity,
observed-versus-interpreted evidence, persistent presentation state, and a
research-use disclaimer without manufacturing clinical findings.

## Build a zip for teammates

On macOS, this also creates a zip under `theme-kit/dist/`:

```bash
./install.sh --zip
```

The zip is architecture-specific and locally built. The kit intentionally disables automatic discovery of personal Apple signing certificates and applies a local ad-hoc signature, which is appropriate for a source-side developer install but is not a distribution identity. For company-wide distribution, re-sign and notarize the app with your organization's **Developer ID Application** identity before publishing it. The source installer is the more transparent option for development teams.

## Remove the theme

Quit Hermes, then run:

```bash
./uninstall.sh
```

The uninstaller only reverses the patch when it still matches exactly, then rebuilds stock Hermes. If Hermes was updated or the same files were edited afterward, it stops without overwriting those changes; the timestamped backup remains available for manual recovery.

For data safety, uninstalling the visual package does not delete Plugins or the GNT SQLite task history. Disable them with `hermes plugins disable canvas-artifact` and `hermes plugins disable gnt-pipeline`; remove their directories only after retaining any data or backups you need.

## Hermes updates

Hermes updates may replace the source tree or packaged app. Re-run `./install.sh` after an update. The installer will either:

- reapply successfully when the relevant source stayed compatible; or
- upgrade an exact earlier Biomedical Research theme installation to the current theme and file-preview feature set; or
- stop before changing anything when the upstream files moved enough to require a refreshed patch.

This patch targets the local Hermes source at commit `477c08b` (desktop package `0.17.0`, UI build reporting `v0.19.0`).

## Files in this kit

- `install.sh` — guarded install, build, pack, and optional zip.
- `uninstall.sh` — guarded reverse patch and rebuild.
- `sign-macos-app.sh` — deterministic inside-out local signing and strict bundle verification.
- `patches/biomedical-research.patch` — auditable source-only patch.
- `patches/biomedical-research-v9.patch` — upgrade baseline for the previous prompt-driven Canvas release.
- `patches/biomedical-research-v8.patch` — upgrade baseline for the previous Canvas runtime release.
- `patches/biomedical-research-v7.patch` — upgrade baseline for the previous GNT/file-preview release.
- `plugins/gnt-pipeline/` — auditable Plugin/Adapter source bundled with the macOS installer.
- `plugins/gnt-pipeline-0.2.1.zip` — UI-independent server deployment archive.
- `plugins/canvas-artifact/` — deterministic Canvas lifecycle Plugin source.
- `plugins/canvas-artifact-0.3.1.zip` — UI-independent Agent API/Dashboard deployment archive.
