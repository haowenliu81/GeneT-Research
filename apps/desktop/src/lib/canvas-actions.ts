export type HermesCanvasAction =
  | { type: 'openAgent'; agentId: string }
  | { type: 'newComposerChat'; userPrompt?: string }
  | {
      type: 'openFile'
      path: string
      selection?: {
        startLineNumber: number
        startColumn?: number
        endLineNumber?: number
        endColumn?: number
      }
    }

function finitePositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function boundedString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const clean = value.trim()

  return clean && clean.length <= maxLength ? clean : null
}

export function canvasActionFromUnknown(value: unknown): HermesCanvasAction | null {
  if (!value || typeof value !== 'object') {
    return null
  }

  const action = value as Record<string, unknown>

  if (action.type === 'newComposerChat') {
    if (action.userPrompt === undefined) {
      return { type: 'newComposerChat' }
    }

    const userPrompt = boundedString(action.userPrompt, 20_000)

    return userPrompt ? { type: 'newComposerChat', userPrompt } : null
  }

  if (action.type === 'openAgent') {
    const agentId = boundedString(action.agentId, 256)

    return agentId ? { agentId, type: 'openAgent' } : null
  }

  if (action.type !== 'openFile') {
    return null
  }

  const targetPath = boundedString(action.path, 4096)

  if (!targetPath) {
    return null
  }

  if (action.selection === undefined) {
    return { path: targetPath, type: 'openFile' }
  }

  if (!action.selection || typeof action.selection !== 'object') {
    return null
  }

  const selection = action.selection as Record<string, unknown>

  if (!finitePositiveInteger(selection.startLineNumber)) {
    return null
  }

  for (const key of ['startColumn', 'endLineNumber', 'endColumn'] as const) {
    if (selection[key] !== undefined && !finitePositiveInteger(selection[key])) {
      return null
    }
  }

  return {
    path: targetPath,
    selection: {
      startLineNumber: selection.startLineNumber,
      ...(selection.startColumn !== undefined && { startColumn: selection.startColumn as number }),
      ...(selection.endLineNumber !== undefined && { endLineNumber: selection.endLineNumber as number }),
      ...(selection.endColumn !== undefined && { endColumn: selection.endColumn as number })
    },
    type: 'openFile'
  }
}
