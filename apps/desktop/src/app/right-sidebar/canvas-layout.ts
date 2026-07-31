interface CanvasTerminalLayoutState {
  canvasVisible: boolean
  terminalExpanded: boolean
  wasCanvasVisible: boolean
}

/**
 * Canvas needs vertical room for the artifact itself. Collapse an expanded
 * terminal only on the closed → open edge, so a user can explicitly reopen
 * the terminal while continuing to work in the same Canvas.
 */
export function shouldCollapseTerminalForCanvasOpen({
  canvasVisible,
  terminalExpanded,
  wasCanvasVisible
}: CanvasTerminalLayoutState): boolean {
  return canvasVisible && !wasCanvasVisible && terminalExpanded
}
