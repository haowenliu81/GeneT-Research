import { describe, expect, it } from 'vitest'

import { canvasActionFromUnknown } from './canvas-actions'

describe('canvasActionFromUnknown', () => {
  it('accepts the bounded host actions used by canvases', () => {
    expect(canvasActionFromUnknown({ type: 'newComposerChat', userPrompt: 'Explain this evidence' })).toEqual({
      type: 'newComposerChat',
      userPrompt: 'Explain this evidence'
    })
    expect(
      canvasActionFromUnknown({
        path: './evidence.tsv',
        selection: { endLineNumber: 12, startLineNumber: 8 },
        type: 'openFile'
      })
    ).toEqual({
      path: './evidence.tsv',
      selection: { endLineNumber: 12, startLineNumber: 8 },
      type: 'openFile'
    })
  })

  it('rejects malformed actions instead of forwarding arbitrary webview payloads', () => {
    expect(canvasActionFromUnknown({ type: 'openFile', path: '' })).toBeNull()
    expect(canvasActionFromUnknown({ type: 'openFile', path: 'a', selection: { startLineNumber: 0 } })).toBeNull()
    expect(canvasActionFromUnknown({ type: 'newComposerChat', userPrompt: 42 })).toBeNull()
    expect(canvasActionFromUnknown({ type: 'shell', command: 'rm' })).toBeNull()
  })
})
