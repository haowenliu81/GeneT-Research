import { afterEach, describe, expect, it, vi } from 'vitest'

import { normalizeOrLocalPreviewTarget } from './local-preview'

describe('normalizeOrLocalPreviewTarget Canvas diagnostics', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('propagates Canvas compiler diagnostics from the main process', async () => {
    const compileError = new Error(
      '517:3 Unbounded loop statements are not allowed; derive display data with finite array operations.'
    )

    Object.defineProperty(window, 'hermesDesktop', {
      configurable: true,
      value: {
        normalizePreviewTarget: vi.fn(async () => {
          throw compileError
        })
      }
    })

    await expect(
      normalizeOrLocalPreviewTarget('/work/deafness-gene-knowledge-graph.canvas.tsx', '/work')
    ).rejects.toThrow('517:3 Unbounded loop statements are not allowed')
  })
})
