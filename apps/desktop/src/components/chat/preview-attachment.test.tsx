import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RIGHT_RAIL_PREVIEW_TAB_ID, selectRightRailTab } from '@/store/layout'
import { $filePreviewTabs, $filePreviewTarget, type PreviewTarget } from '@/store/preview'
import { $currentCwd } from '@/store/session'

import { PreviewAttachment } from './preview-attachment'

function normalizedFile(source: string): PreviewTarget {
  return {
    kind: 'file',
    label: 'report.md',
    language: 'markdown',
    path: '/work/output/report.md',
    previewKind: 'text',
    source,
    url: 'file:///work/output/report.md'
  }
}

describe('PreviewAttachment file chip', () => {
  beforeEach(() => {
    $currentCwd.set('/work')
    $filePreviewTabs.set([])
    selectRightRailTab(RIGHT_RAIL_PREVIEW_TAB_ID)
  })

  afterEach(() => {
    cleanup()
    $currentCwd.set('')
    $filePreviewTabs.set([])
    selectRightRailTab(RIGHT_RAIL_PREVIEW_TAB_ID)
    vi.restoreAllMocks()
  })

  it('resolves a workspace-relative path and opens it in the right file rail', async () => {
    const normalizePreviewTarget = vi.fn(async (target: string) => normalizedFile(target))

    Object.defineProperty(window, 'hermesDesktop', {
      configurable: true,
      value: { normalizePreviewTarget }
    })

    render(<PreviewAttachment label="report.md" source="manual" target="output/report.md" variant="chip" />)

    fireEvent.click(screen.getByRole('button', { name: 'Open report.md in file preview' }))

    await waitFor(() => {
      expect($filePreviewTarget.get()?.path).toBe('/work/output/report.md')
    })

    expect(normalizePreviewTarget).toHaveBeenCalledWith('output/report.md', '/work')
  })

  it('automatically opens a newly completed Canvas artifact', async () => {
    const canvasTarget: PreviewTarget = {
      canvasId: 'canvas-1',
      kind: 'file',
      label: 'gene-map.canvas.tsx',
      language: 'tsx',
      path: '/work/gene-map.canvas.tsx',
      preloadUrl: 'file:///work/canvas-preload.js',
      previewKind: 'canvas',
      source: '/work/gene-map.canvas.tsx',
      url: 'file:///work/rendered-canvas.html',
      watchUrl: 'file:///work/watch'
    }

    const normalizePreviewTarget = vi.fn(async () => canvasTarget)

    Object.defineProperty(window, 'hermesDesktop', {
      configurable: true,
      value: { normalizePreviewTarget }
    })

    render(
      <PreviewAttachment
        autoOpen
        label="gene-map.canvas.tsx"
        source="manual"
        target="/work/gene-map.canvas.tsx"
        variant="chip"
      />
    )

    await waitFor(() => {
      expect($filePreviewTarget.get()?.previewKind).toBe('canvas')
    })

    expect(normalizePreviewTarget).toHaveBeenCalledTimes(1)
  })
})
