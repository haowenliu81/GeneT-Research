import { describe, expect, it } from 'vitest'

import { extractMessageFileArtifacts } from './file-artifacts'

const writePart = (
  path: string,
  result: unknown,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> => ({
  args: { path },
  result,
  toolCallId: `write:${path}`,
  toolName: 'write_file',
  type: 'tool-call',
  ...overrides
})

describe('extractMessageFileArtifacts', () => {
  it('rebuilds a refreshed write_file artifact from the persisted resolved path', () => {
    const artifacts = extractMessageFileArtifacts([
      writePart('outputs/report.md', {
        files_modified: ['/Users/research/outputs/report.md'],
        resolved_path: '/Users/research/outputs/report.md'
      })
    ])

    expect(artifacts).toEqual([
      {
        id: '/Users/research/outputs/report.md',
        label: 'report.md',
        target: '/Users/research/outputs/report.md',
        toolCallId: 'write:outputs/report.md',
        toolName: 'write_file'
      }
    ])
  })

  it('deduplicates resolved_path and files_modified while preserving multiple outputs', () => {
    const artifacts = extractMessageFileArtifacts([
      writePart('summary.md', {
        files_modified: ['/work/summary.md', '/work/source.csv'],
        resolved_path: '/work/summary.md'
      }),
      writePart('/work/summary.md', { resolved_path: '/work/summary.md' })
    ])

    expect(artifacts.map(artifact => artifact.target)).toEqual(['/work/summary.md', '/work/source.csv'])
  })

  it('falls back to the tool arguments for older successful results without path metadata', () => {
    const artifacts = extractMessageFileArtifacts([writePart('analysis/results.tsv', { bytes_written: 42 })])

    expect(artifacts.map(artifact => artifact.target)).toEqual(['analysis/results.tsv'])
  })

  it('rebuilds a Canvas Artifact tool result after refresh', () => {
    const artifacts = extractMessageFileArtifacts([
      {
        args: { name: 'gene-evidence-map', operation: 'create' },
        result: {
          path: '/work/.hermes/canvases/gene-evidence-map.canvas.tsx',
          source_hash: 'a'.repeat(64),
          status: 'completed',
          version: 1
        },
        toolCallId: 'canvas:1',
        toolName: 'canvas_artifact',
        type: 'tool-call'
      }
    ])

    expect(artifacts).toEqual([
      {
        id: '/work/.hermes/canvases/gene-evidence-map.canvas.tsx',
        label: 'gene-evidence-map.canvas.tsx',
        target: '/work/.hermes/canvases/gene-evidence-map.canvas.tsx',
        toolCallId: 'canvas:1',
        toolName: 'canvas_artifact'
      }
    ])
  })

  it('ignores pending, failed, non-file, and invalid directory targets', () => {
    const artifacts = extractMessageFileArtifacts([
      writePart('/work/pending.md', undefined),
      writePart('/work/failed.md', { error: 'permission denied' }),
      writePart('/work/failed-too.md', { success: false }),
      writePart('/work/folder/', { success: true }),
      {
        args: { path: '/work/input.md' },
        result: { content: 'hello' },
        toolCallId: 'read:1',
        toolName: 'read_file',
        type: 'tool-call'
      }
    ])

    expect(artifacts).toEqual([])
  })
})
