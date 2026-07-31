import { describe, expect, it } from 'vitest'

import { canvasArtifactViewModel } from './canvas-artifact'

describe('canvasArtifactViewModel', () => {
  it('reads a completed versioned artifact result', () => {
    const model = canvasArtifactViewModel(
      { name: 'gene-evidence-map', operation: 'create', title: 'Gene evidence map' },
      JSON.stringify({
        artifact: {
          path: '/work/.hermes/canvases/gene-evidence-map.canvas.tsx',
          source_hash: 'a'.repeat(64),
          version: 2
        },
        name: 'gene-evidence-map',
        operation: 'create',
        status: 'completed',
        title: 'Gene evidence map',
        validation: {
          quality: {
            passed: true,
            profile: 'canvas-visual-v0.3.1',
            usesEvidenceGraph: true,
            warnings: []
          }
        }
      })
    )

    expect(model.path).toBe('/work/.hermes/canvases/gene-evidence-map.canvas.tsx')
    expect(model.sourceHash).toBe('a'.repeat(64))
    expect(model.version).toBe(2)
    expect(model.status).toBe('completed')
    expect(model.qualityPassed).toBe(true)
    expect(model.qualityProfile).toBe('canvas-visual-v0.3.1')
  })

  it('preserves structured compiler locations', () => {
    const model = canvasArtifactViewModel(
      { name: 'bad-canvas', operation: 'update' },
      {
        error: { code: 'validation_failed', message: 'Canvas compiler rejected the source.' },
        status: 'error',
        validation: {
          valid: false,
          issues: [{ column: 9, line: 12, message: 'fetch is not allowed in Canvas files.' }]
        }
      }
    )

    expect(model.errorCode).toBe('validation_failed')
    expect(model.issues).toEqual([
      { column: 9, line: 12, message: 'fetch is not allowed in Canvas files.' }
    ])
  })
})
