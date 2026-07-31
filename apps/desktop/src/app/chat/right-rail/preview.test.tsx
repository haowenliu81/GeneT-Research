import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { $rightRailActiveTabId } from '@/store/layout'
import { $filePreviewTabs, $previewTarget, type PreviewTarget } from '@/store/preview'

import { ChatPreviewRail } from './preview'

vi.mock('./preview-pane', () => ({
  PreviewPane: ({ target }: { target: PreviewTarget }) => <div data-testid="preview-pane">{target.label}</div>
}))

const script: PreviewTarget = {
  kind: 'file',
  label: '三个和尚_剧本.md',
  path: '/Users/a8/空肚子吃饭/三个和尚_剧本.md',
  previewKind: 'text',
  source: '/Users/a8/空肚子吃饭/三个和尚_剧本.md',
  url: 'file:///Users/a8/空肚子吃饭/三个和尚_剧本.md'
}

const storyboard: PreviewTarget = {
  kind: 'file',
  label: '三个和尚_分镜方案.md',
  path: '/Users/a8/空肚子吃饭/三个和尚_分镜方案.md',
  previewKind: 'text',
  source: '/Users/a8/空肚子吃饭/三个和尚_分镜方案.md',
  url: 'file:///Users/a8/空肚子吃饭/三个和尚_分镜方案.md'
}

beforeEach(() => {
  $previewTarget.set(null)
  $filePreviewTabs.set([
    { id: `file:${script.url}`, target: script },
    { id: `file:${storyboard.url}`, target: storyboard }
  ])
  $rightRailActiveTabId.set(`file:${script.url}`)
})

afterEach(() => {
  cleanup()
  $previewTarget.set(null)
  $filePreviewTabs.set([])
  $rightRailActiveTabId.set('preview')
})

describe('ChatPreviewRail file tabs', () => {
  it('renders accessible file tabs and switches the active preview', () => {
    render(<ChatPreviewRail />)

    const scriptTab = screen.getByRole('tab', { name: script.label })
    const storyboardTab = screen.getByRole('tab', { name: storyboard.label })

    expect(scriptTab.getAttribute('aria-selected')).toBe('true')
    expect(storyboardTab.getAttribute('aria-selected')).toBe('false')
    expect(screen.getByTestId('preview-pane').textContent).toBe(script.label)

    fireEvent.click(storyboardTab)

    expect(storyboardTab.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('preview-pane').textContent).toBe(storyboard.label)
  })

  it('offers a discoverable close button for each file', () => {
    render(<ChatPreviewRail />)

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${script.label}$`) }))

    expect(screen.queryByRole('tab', { name: script.label })).toBeNull()
    expect(screen.getByRole('tab', { name: storyboard.label }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('preview-pane').textContent).toBe(storyboard.label)
  })
})
