'use client'

import { type ToolCallMessagePartProps } from '@assistant-ui/react'
import { type FC, useMemo } from 'react'

import { parseMaybeObject } from '@/components/assistant-ui/tool/fallback-model/format'
import { PreviewAttachment } from '@/components/chat/preview-attachment'
import { AlertCircle, CheckCircle2, Loader2, Palette } from '@/lib/icons'
import { cn } from '@/lib/utils'

type JsonRecord = Record<string, unknown>

export interface CanvasArtifactViewModel {
  errorCode: string
  errorMessage: string
  issues: Array<{ column: number; line: number; message: string }>
  name: string
  operation: string
  path: string
  qualityPassed: boolean | null
  qualityProfile: string
  qualityWarnings: Array<{ code: string; message: string }>
  sourceHash: string
  status: string
  title: string
  version: number | null
}

function record(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function issueRows(value: unknown): CanvasArtifactViewModel['issues'] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map(item => record(item))
    .map(item => ({
      column: number(item.column) || 1,
      line: number(item.line) || 1,
      message: text(item.message) || 'Canvas compiler error'
    }))
    .slice(0, 5)
}

function qualityRows(value: unknown): CanvasArtifactViewModel['qualityWarnings'] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map(item => record(item))
    .map(item => ({
      code: text(item.code),
      message: text(item.message)
    }))
    .filter(item => item.message)
    .slice(0, 3)
}

export function canvasArtifactViewModel(args: unknown, result: unknown): CanvasArtifactViewModel {
  const request = parseMaybeObject(args)
  const response = parseMaybeObject(result)
  const artifact = record(response.artifact)
  const validation = record(response.validation)
  const quality = record(validation.quality)
  const error = record(response.error)
  const name = text(response.name) || text(request.name)
  const title = text(response.title) || text(request.title) || name.replaceAll('-', ' ')

  return {
    errorCode: text(error.code),
    errorMessage: text(error.message),
    issues: issueRows(validation.issues),
    name,
    operation: text(response.operation) || text(request.operation) || 'create',
    path: text(response.path) || text(artifact.path),
    qualityPassed: typeof quality.passed === 'boolean' ? quality.passed : null,
    qualityProfile: text(quality.profile),
    qualityWarnings: qualityRows(quality.warnings),
    sourceHash: text(response.source_hash) || text(artifact.source_hash),
    status: text(response.status) || (result === undefined ? 'running' : ''),
    title,
    version: number(response.version) ?? number(artifact.version)
  }
}

function operationCopy(operation: string): string {
  if (operation === 'update') {
    return '更新 Canvas'
  }

  if (operation === 'validate') {
    return '校验 Canvas'
  }

  return '创建 Canvas'
}

export const CanvasArtifactTool: FC<ToolCallMessagePartProps> = ({ args, isError, result }) => {
  const model = useMemo(() => canvasArtifactViewModel(args, result), [args, result])
  const failed = isError || model.status === 'error'
  const done = ['completed', 'validated'].includes(model.status)
  const pending = !failed && !done

  const subtitle = failed
    ? model.errorMessage || 'Canvas 处理失败'
    : done
      ? model.operation === 'validate'
        ? model.qualityPassed === false
          ? '编译通过 · 存在视觉契约建议'
          : '已通过受限编译器与视觉契约校验'
        : `${model.qualityPassed === false ? '编译通过并保存' : '已通过校验并保存'}${model.version ? ` · v${model.version}` : ''}`
      : '正在执行路径约束、编译校验与原子写入'

  return (
    <section
      className="my-2 overflow-hidden rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) shadow-[0_5px_16px_color-mix(in_srgb,#111827_5%,transparent)]"
      data-slot="canvas-artifact-tool"
    >
      <header className="flex items-center gap-2.5 px-3 py-2.5">
        <span
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-xl',
            failed
              ? 'bg-destructive/10 text-destructive'
              : 'bg-[color-mix(in_srgb,var(--dt-accent)_14%,transparent)] text-[var(--dt-accent)]'
          )}
        >
          {failed ? (
            <AlertCircle aria-hidden className="size-4.5" />
          ) : pending ? (
            <Loader2 aria-hidden className="size-4.5 animate-spin" />
          ) : (
            <Palette aria-hidden className="size-4.5" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[0.78rem] font-semibold text-foreground">
              {model.title || model.name || 'Hermes Canvas'}
            </h3>
            <span className="shrink-0 rounded-full bg-(--ui-bg-secondary) px-1.5 py-0.5 text-[0.58rem] text-(--ui-text-tertiary)">
              {operationCopy(model.operation)}
            </span>
          </div>
          <p
            className={cn('mt-0.5 truncate text-[0.63rem]', failed ? 'text-destructive' : 'text-(--ui-text-tertiary)')}
          >
            {subtitle}
          </p>
        </div>

        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[0.62rem] font-medium',
            failed
              ? 'bg-destructive/10 text-destructive'
              : done
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'bg-[color-mix(in_srgb,var(--dt-accent)_10%,transparent)] text-[var(--dt-accent)]'
          )}
        >
          {failed ? (
            <AlertCircle className="size-3" />
          ) : done ? (
            <CheckCircle2 className="size-3" />
          ) : (
            <Loader2 className="size-3 animate-spin" />
          )}
          {failed ? '失败' : done ? '已完成' : '处理中'}
        </span>
      </header>

      {failed && model.issues.length > 0 && (
        <div className="border-t border-(--ui-stroke-tertiary) px-3 py-2">
          <div className="space-y-1 rounded-xl bg-destructive/5 px-2.5 py-2 text-[0.66rem] text-destructive">
            {model.issues.map((issue, index) => (
              <p key={`${issue.line}:${issue.column}:${index}`}>
                <span className="font-mono">
                  L{issue.line}:{issue.column}
                </span>{' '}
                {issue.message}
              </p>
            ))}
          </div>
        </div>
      )}

      {done && model.path && (
        <div className="border-t border-(--ui-stroke-tertiary) px-3 py-2.5">
          {model.qualityWarnings.length > 0 && (
            <div className="mb-2 space-y-1 rounded-xl bg-amber-500/8 px-2.5 py-2 text-[0.64rem] text-amber-800 dark:text-amber-200">
              {model.qualityWarnings.map((warning, index) => (
                <p key={`${warning.code}:${index}`}>{warning.message}</p>
              ))}
            </div>
          )}
          <PreviewAttachment
            label={model.name ? `${model.name}.canvas.tsx` : undefined}
            source="tool-result"
            target={model.path}
          />
          {model.sourceHash && (
            <p className="mt-1.5 truncate font-mono text-[0.58rem] text-(--ui-text-tertiary)">
              sha256 {model.sourceHash.slice(0, 12)}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
