---
name: canvas
description: Create or update a standalone interactive Hermes Canvas from research results, structured data, analyses, reports, diagrams, tables, charts, timelines, evidence maps, biomedical networks, or other content that benefits from a durable visual artifact beside the chat. Use when the user invokes /canvas, asks to visualize findings as an interactive artifact or dashboard, or wants an existing .canvas.tsx updated.
---

# Hermes Canvas

Create one durable `.canvas.tsx` React artifact that Hermes can render beside
the conversation. Prefer a canvas over a long Markdown table or a wall of
structured results.

## Workflow

1. Decide whether the requested result is a standalone visual artifact.
2. Gather and validate the source data before choosing a layout. Classify the
   artifact as `observed`, `partial`, or `illustrative`:
   - `observed`: the user or a trusted tool supplied concrete findings.
   - `partial`: some concrete findings exist and some material fields are
     unavailable.
   - `illustrative`: no underlying findings exist; only a structure or concept
     was requested.
3. Read [visual-recipes.md](references/visual-recipes.md) and select the
   closest tested composition. Read [component-api.md](references/component-api.md)
   only for the primitives used by that recipe. For biomedical content, also
   read [biomedical-patterns.md](references/biomedical-patterns.md).
4. Choose a stable lowercase kebab-case artifact name without a directory or
   extension. Reuse the previous name when the user is iterating on a Canvas.
5. Author the complete standalone TSX source in memory.
6. Call `canvas_artifact` exactly once with `operation=create`, the name, title,
   and full source. Use `operation=update` for a known existing artifact and
   pass its most recent `expected_source_hash` when available.
7. If the tool returns `validation_failed`, fix every structured line/column
   issue and call `canvas_artifact` again with the corrected full source. If
   `validation.quality.passed=false`, fix every visual-contract warning before
   delivery. Do not use terminal, `write_file`, or `patch` to persist a Canvas,
   and do not run a second ad-hoc compiler.
8. Only after the tool returns `status=completed`, link its exact absolute
   `path` and summarize what the Canvas shows in one sentence. Hermes opens a
   newly completed artifact automatically and preserves its versioned file
   chip after refresh.

If `canvas_artifact` is unavailable, report that the Canvas Artifact Plugin
must be installed or enabled. Do not silently fall back to direct file writes.

## Authoring contract

- Import only from `@hermes/canvas`.
- Default-export one top-level React component.
- Keep data inline. Do not call `fetch`, access Node APIs, import npm packages,
  or read files at runtime.
- For biomedical evidence artifacts, declare
  `const DATA_MODE = 'observed' | 'partial' | 'illustrative'` with the one
  applicable literal value and display that state near the title.
- Do not create helper modules, stylesheets, lockfiles, or a new application.
- Do not use `for`, `for...of`, `for...in`, `while`, or `do...while`. The
  Canvas compiler rejects unbounded loops. Derive display data with finite
  `map`, `filter`, `reduce`, `flatMap`, `slice`, `sort`, and `Array.from`
  operations instead.
- Do not use dynamic imports, `async`/`await`, timers, browser globals, network
  APIs, `dangerouslySetInnerHTML`, or raw `<script>`, `<style>`, `<iframe>`,
  `<object>`, `<embed>`, `<form>`, `<link>`, `<meta>`, `<base>`, or `<webview>`
  elements.
- Use `useCanvasState` only for presentation state such as filters, tabs, and
  selections.
- Use `useCanvasAction` when a button should open a file or ask Hermes a
  follow-up question.
- Preserve every supplied biomedical identifier, value, rank, score, unit,
  relationship, citation, and provenance field that is relevant to the
  requested visual. Do not summarize exact evidence away merely to make the
  layout simpler.
- Omit sections that have neither supplied data nor decision value. Never
  manufacture placeholder or zero-filled findings. In `partial` mode, show
  material missing fields explicitly as unavailable without replacing the
  concrete fields that are present.
- Label every chart with the metric, units, source, and time range when those
  apply.
- Use host theme tokens or built-in components. Do not hardcode a competing
  design system.
- Use `EvidenceGraph` for evidence chains, directional biomedical networks,
  and dependency diagrams. Supply semantic `nodes` and `edges`; use
  `subtitle`, `detail`, and `metric` to retain exact node-level evidence when
  present. Do not recreate its SVG, arrow, sizing, or layout logic.
- Use raw `computeDAGLayout` only when the requested diagram cannot be
  represented by `EvidenceGraph`, and then follow its exact `from`/`to`,
  `horizontal`/`vertical`, and fixed node-size contract.

## Composition

- Establish one clear primary finding or question.
- Use open sections for narrative and cards for bounded groups. A compact grid
  of evidence summaries is appropriate when each card carries a distinct
  evidence layer; avoid repetitive decorative cards that add no data.
- Use tables for exact values, charts for comparisons or trends, and DAGs for
  directional relationships.
- Keep controls close to the content they affect.
- Prefer neutral surfaces with restrained biomedical teal accents.
- Avoid gradients, decorative shadows, emoji icons, rainbow coloring, and
  oversized headings.
- Keep the first viewport legible at 720-1100 px: one compact title and summary,
  one primary visual, and the beginning of exact supporting detail. Continue
  below the fold with complete tables, citations, and provenance when the
  source data is rich. “One primary visual” does not mean “one content block.”

## Biomedical integrity

- Treat patient, pedigree, phenotype, variant, and evidence relationships as
  data, not decoration.
- Preserve sample-to-person identity. Never merge or infer proband, father, or
  mother VCF relationships.
- Distinguish observed values, computed scores, model interpretations, and
  missing data visually and textually.
- Treat non-fabrication as a provenance rule, not a density limit. Real values
  supplied by the user or a validated tool should be displayed completely and
  prominently. Never replace them with generic labels such as “候选基因” or
  “文献证据”.
- In `observed` or `partial` mode, pair the relationship view with exact-value
  tables or detail sections for supplied HPO terms, genes, variants, scores,
  classifications, publications, and source files. The graph communicates
  structure; it is not a substitute for exact evidence.
- Do not invent variants, genes, HPO terms, citations, ACMG classifications, or
  clinical conclusions.
- When the user asks for a layout but provides no underlying data, use generic
  labels such as “表型证据”, “候选基因”, and “文献证据”. Mark the Canvas visibly
  as “结构示意 / Illustrative”. Never fill an illustrative Canvas with plausible
  identifiers, PMIDs, scores, or patient findings.
- Include a concise research-use disclaimer for diagnostic or patient-facing
  results.
- Prefer deterministic source data for tables and networks; use the Agent only
  to choose presentation and explain evidence.

## Pre-delivery check

- The file imports only `@hermes/canvas`.
- The default export renders without external data or network access.
- The bundled validator completed successfully for the exact file being
   delivered, as reported by `canvas_artifact.validation.valid=true`. Source
   inspection alone is not sufficient.
- The v0.3.1 visual contract completed without warnings, as reported by
  `canvas_artifact.validation.quality.passed=true`.
- Never claim that type checking, rendering, or visual verification passed
  unless the corresponding tool actually ran and returned success.
- The visual hierarchy remains understandable without the chat transcript.
- The rendered artifact retains all relevant concrete fields from the user or
  trusted tool output. Spot-check identifiers and numeric values against the
  source before delivery.
- Labels, units, provenance, and uncertainty are visible.
- Empty or unavailable analyses are omitted rather than rendered as zeros.
- Interactive actions are explicit and do not mutate clinical source data.
- Standard evidence graphs use `EvidenceGraph`, have at least one meaningful
  edge label, and do not rely on model-authored SVG coordinates.
- `observed` and `partial` biomedical reports do not rely on a graph alone:
  exact supplied values remain available in tables or dedicated detail
  sections.
