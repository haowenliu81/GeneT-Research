import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function assessVisualContract(source: string) {
  const warnings: Array<{ code: string; message: string }> = []
  const usesEvidenceGraph = /\bEvidenceGraph\b/.test(source)
  const usesLowLevelDAG = /\bcomputeDAGLayout\s*\(/.test(source)
  const dataModeMatch = source.match(
    /\b(?:DATA_MODE|dataMode)\s*=\s*['"](observed|partial|illustrative)['"]/
  )
  const dataMode = dataModeMatch?.[1] ?? null
  const hasExactTable = /<Table\b/.test(source)
  const hasConcreteBiomedicalIdentifier =
    /\b(?:HP:\d{7}|PMID:?\s*\d{6,9}|rs\d{3,}|(?:chr)?(?:[1-9]|1\d|2[0-2]|X|Y|M|MT):\d+)\b/i.test(
      source
    )

  if (usesLowLevelDAG && !usesEvidenceGraph) {
    warnings.push({
      code: 'low_level_dag_layout',
      message:
        'Prefer EvidenceGraph for biomedical evidence chains; it owns the tested layout, sizing, theme, and empty-state contract.'
    })
  }
  if (/<svg\b/i.test(source) && !/<svg\b[^>]*\bviewBox\s*=/i.test(source)) {
    warnings.push({
      code: 'svg_missing_viewbox',
      message: 'Inline SVG should define a viewBox so the preview remains responsive.'
    })
  }
  if (/\bnodes\s*=\s*\{\s*\[\s*\]\s*\}/.test(source)) {
    warnings.push({
      code: 'empty_graph_nodes',
      message: 'Do not render an empty graph; omit the section or provide an explicit empty-state explanation.'
    })
  }
  if (usesEvidenceGraph && dataMode === null) {
    warnings.push({
      code: 'evidence_data_mode_missing',
      message:
        'Declare DATA_MODE as observed, partial, or illustrative so evidence fidelity can be validated.'
    })
  }
  if (
    (dataMode === 'observed' || dataMode === 'partial') &&
    usesEvidenceGraph &&
    !hasExactTable
  ) {
    warnings.push({
      code: 'exact_evidence_detail_missing',
      message:
        'Observed or partial biomedical evidence needs an exact-value Table in addition to the relationship graph.'
    })
  }
  if (
    (dataMode === 'observed' || dataMode === 'partial') &&
    /\bIllustrative\b|结构示意|No patient data/i.test(source)
  ) {
    warnings.push({
      code: 'contradictory_data_mode',
      message:
        'Observed or partial evidence cannot be labelled illustrative or “No patient data”.'
    })
  }
  if (dataMode === 'illustrative' && hasConcreteBiomedicalIdentifier) {
    warnings.push({
      code: 'illustrative_identifier_fabrication_risk',
      message:
        'Illustrative Canvas source contains realistic biomedical identifiers. Use generic labels unless those values are observed.'
    })
  }

  return {
    passed: warnings.length === 0,
    profile: 'canvas-visual-v0.3.1',
    usesEvidenceGraph,
    dataMode,
    warnings
  }
}

function errorPayload(error: unknown) {
  const candidate = error as {
    issues?: Array<{ column?: number; line?: number; message?: string }>
    message?: string
  }
  const issues = Array.isArray(candidate?.issues)
    ? candidate.issues.map(issue => ({
        column: Number(issue.column) || 1,
        line: Number(issue.line) || 1,
        message: String(issue.message || 'Canvas compiler error')
      }))
    : []

  return {
    valid: false,
    message: String(candidate?.message || error || 'Canvas compiler rejected the source.'),
    issues
  }
}

async function main() {
  const sourcePath = process.argv[2] ? path.resolve(process.argv[2]) : ''

  if (!sourcePath.toLowerCase().endsWith('.canvas.tsx')) {
    console.log(JSON.stringify({ valid: false, message: 'Expected a .canvas.tsx source path.', issues: [] }))
    process.exitCode = 2
    return
  }

  try {
    const source = fs.readFileSync(sourcePath, 'utf8')
    const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
    const repositoryRoot = process.env.HERMES_CANVAS_REPOSITORY_ROOT
      ? path.resolve(process.env.HERMES_CANVAS_REPOSITORY_ROOT)
      : path.resolve(scriptDirectory, '../../../../..')
    const compilerPath = path.join(repositoryRoot, 'apps/desktop/electron/canvas-compiler.ts')
    const { compileCanvasFile } = await import(pathToFileURL(compilerPath).href)
    const result = await compileCanvasFile({
      assetRoot: path.join(repositoryRoot, 'apps/desktop/dist/canvas'),
      cacheRoot: path.join(os.tmpdir(), 'hermes-canvas-artifact-validation'),
      sourcePath
    })

    console.log(
      JSON.stringify({
        canvasId: result.canvasId,
        sourceHash: result.sourceHash,
        sourcePath,
        valid: true,
        issues: [],
        quality: assessVisualContract(source)
      })
    )
  } catch (error) {
    console.log(JSON.stringify(errorPayload(error)))
    process.exitCode = 1
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  void main()
}
