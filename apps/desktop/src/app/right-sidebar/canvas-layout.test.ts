import { describe, expect, it } from 'vitest'

import { shouldCollapseTerminalForCanvasOpen } from './canvas-layout'

describe('shouldCollapseTerminalForCanvasOpen', () => {
  it('collapses an expanded terminal when Canvas first opens', () => {
    expect(
      shouldCollapseTerminalForCanvasOpen({
        canvasVisible: true,
        terminalExpanded: true,
        wasCanvasVisible: false
      })
    ).toBe(true)
  })

  it('respects a terminal the user reopens while Canvas remains visible', () => {
    expect(
      shouldCollapseTerminalForCanvasOpen({
        canvasVisible: true,
        terminalExpanded: true,
        wasCanvasVisible: true
      })
    ).toBe(false)
  })

  it('does nothing when Canvas is closed or the terminal is already collapsed', () => {
    expect(
      shouldCollapseTerminalForCanvasOpen({
        canvasVisible: false,
        terminalExpanded: true,
        wasCanvasVisible: true
      })
    ).toBe(false)
    expect(
      shouldCollapseTerminalForCanvasOpen({
        canvasVisible: true,
        terminalExpanded: false,
        wasCanvasVisible: false
      })
    ).toBe(false)
  })
})
