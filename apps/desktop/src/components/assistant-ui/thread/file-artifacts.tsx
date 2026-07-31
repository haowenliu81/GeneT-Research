import { useAuiState } from '@assistant-ui/react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { isFileEditTool } from '@/components/assistant-ui/tool/fallback-model'
import { parseMaybeObject } from '@/components/assistant-ui/tool/fallback-model/format'
import { PreviewAttachment } from '@/components/chat/preview-attachment'
import { useI18n } from '@/i18n'
import { FileText } from '@/lib/icons'
import { localFileTargetFromText, previewName } from '@/lib/preview-targets'
import { extractToolErrorMessage } from '@/lib/tool-result-summary'

export interface MessageFileArtifact {
  id: string
  label: string
  target: string
  toolCallId: string
  toolName: string
}

interface ToolLikePart {
  args?: unknown
  isError?: boolean
  result?: unknown
  toolCallId?: unknown
  toolName?: unknown
  type?: unknown
}

const EMPTY_CONTENT: readonly unknown[] = []
const RESULT_PATH_FIELDS = ['resolved_path', 'path', 'file', 'filepath'] as const
const RESULT_PATH_LIST_FIELDS = ['files_modified', 'files_created', 'created_files'] as const
const ARG_PATH_FIELDS = ['path', 'file', 'filepath'] as const

function stringField(record: Record<string, unknown>, fields: readonly string[]): string {
  for (const field of fields) {
    const value = record[field]

    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }

  return ''
}

function stringListField(record: Record<string, unknown>, field: string): string[] {
  const value = record[field]

  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map(item => item.trim())
    : []
}

function resultPaths(result: Record<string, unknown>): string[] {
  const paths: string[] = []
  const direct = stringField(result, RESULT_PATH_FIELDS)

  if (direct) {
    paths.push(direct)
  }

  for (const field of RESULT_PATH_LIST_FIELDS) {
    paths.push(...stringListField(result, field))
  }

  return paths
}

function normalizedArtifactKey(target: string): string {
  return target
    .replace(/^file:\/\//i, '')
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .trim()
}

function successfulCompletedFileTool(part: ToolLikePart): part is ToolLikePart & { toolName: string } {
  if (part.type !== 'tool-call' || typeof part.toolName !== 'string' || !isFileEditTool(part.toolName)) {
    return false
  }

  if (part.result === undefined || part.isError || extractToolErrorMessage(part.result)) {
    return false
  }

  const result = parseMaybeObject(part.result)

  return (
    result.success !== false && result.ok !== false && !/^(?:error|failed|failure)$/i.test(String(result.status || ''))
  )
}

/**
 * Reconstruct the files created or changed by one settled assistant turn.
 *
 * The authoritative transcript already persists both the tool-call arguments
 * and the tool result. Prefer resolved result paths so a relative `args.path`
 * does not produce a duplicate beside its absolute `resolved_path`; fall back
 * to the arguments for older backends that did not return path metadata.
 */
export function extractMessageFileArtifacts(content: unknown): MessageFileArtifact[] {
  if (!Array.isArray(content)) {
    return []
  }

  const artifacts = new Map<string, MessageFileArtifact>()

  for (const rawPart of content) {
    if (!rawPart || typeof rawPart !== 'object') {
      continue
    }

    const part = rawPart as ToolLikePart

    if (!successfulCompletedFileTool(part)) {
      continue
    }

    const args = parseMaybeObject(part.args)
    const result = parseMaybeObject(part.result)
    const persistedResultPaths = resultPaths(result)
    const fallbackArgPath = stringField(args, ARG_PATH_FIELDS)
    const candidates = persistedResultPaths.length > 0 ? persistedResultPaths : fallbackArgPath ? [fallbackArgPath] : []

    for (const candidate of candidates) {
      const target = localFileTargetFromText(candidate)

      if (!target) {
        continue
      }

      const id = normalizedArtifactKey(target)

      if (!id || artifacts.has(id)) {
        continue
      }

      artifacts.set(id, {
        id,
        label: previewName(target),
        target,
        toolCallId: typeof part.toolCallId === 'string' ? part.toolCallId : '',
        toolName: part.toolName
      })
    }
  }

  return [...artifacts.values()]
}

/** Stable, refresh-safe artifact footer for a completed assistant turn. */
export function MessageFileArtifacts() {
  const { t } = useI18n()
  const messageRunning = useAuiState(s => s.message.status?.type === 'running')
  const wasRunningRef = useRef(messageRunning)
  const [autoOpenCompletedCanvas, setAutoOpenCompletedCanvas] = useState(false)

  // Keep the selector referentially stable during streaming. The live tool
  // rows remain the only artifact surface until the message settles; then the
  // final content array is read once and becomes the durable artifact footer.
  const completedContent = useAuiState(s => (s.message.status?.type === 'running' ? EMPTY_CONTENT : s.message.content))

  const artifacts = useMemo(() => extractMessageFileArtifacts(completedContent), [completedContent])

  const autoOpenCanvasId = autoOpenCompletedCanvas
    ? artifacts.find(artifact => artifact.target.toLowerCase().endsWith('.canvas.tsx'))?.id
    : undefined

  useEffect(() => {
    if (wasRunningRef.current && !messageRunning) {
      setAutoOpenCompletedCanvas(true)
    }

    wasRunningRef.current = messageRunning
  }, [messageRunning])

  if (artifacts.length === 0) {
    return null
  }

  return (
    <section
      aria-label={t.assistant.thread.turnArtifacts(artifacts.length)}
      className="mt-3 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-secondary)/55 px-2.5 py-2"
      data-slot="aui_message-file-artifacts"
    >
      <div className="mb-1.5 flex items-center gap-1.5 text-[0.7rem] font-medium text-(--ui-text-secondary)">
        <FileText className="size-3.5 text-(--ui-text-tertiary)" />
        <span>{t.assistant.thread.turnArtifacts(artifacts.length)}</span>
      </div>
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {artifacts.map(artifact => (
          <PreviewAttachment
            autoOpen={artifact.id === autoOpenCanvasId}
            key={artifact.id}
            label={artifact.label}
            source="manual"
            target={artifact.target}
            variant="chip"
          />
        ))}
      </div>
    </section>
  )
}
