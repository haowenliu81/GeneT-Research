'use client'

import { type ToolCallMessagePartProps } from '@assistant-ui/react'
import { useStore } from '@nanostores/react'
import { IconDna2 } from '@tabler/icons-react'
import { type FC, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { GntKnowledgeGraph } from '@/components/assistant-ui/tool/gnt-knowledge-graph'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { pluginRest } from '@/hermes'
import { normalizeGntGraph } from '@/lib/gnt-graph'
import { buildGntCanvasReport, buildGntResultCanvasSource, gntResultCanvasFilename } from '@/lib/gnt-result-canvas'
import { AlertCircle, CheckCircle2 } from '@/lib/icons'
import { normalizeOrLocalPreviewTarget } from '@/lib/local-preview'
import { cn } from '@/lib/utils'
import { setCurrentSessionPreviewTarget } from '@/store/preview'
import { $currentCwd } from '@/store/session'

type JsonRecord = Record<string, unknown>

interface GntTaskSnapshot {
  schema_version: 'task-v1'
  tool_call_id: string
  pipeline_task_id?: null | string
  status: string
  stage?: null | string
  progress: number
  result?: JsonRecord | null
  error?: null | string
}

const STAGES = ['病例解析', 'VCF 注释', '动态图谱', 'MedReason', 'BioReason', '交叉验证'] as const

const MODULES = [
  { index: '04', key: 'medreason', subtitle: '临床推理', title: 'MedReason' },
  { index: '05', key: 'bioreason', subtitle: '生物学推理', title: 'BioReason' },
  { index: '06', key: 'crossvalidation', subtitle: '交叉验证', title: 'CrossValidation' }
] as const

type ModuleKey = (typeof MODULES)[number]['key']

const asRecord = (value: unknown): JsonRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : {}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

function parseResult(value: unknown): JsonRecord {
  if (typeof value === 'string') {
    try {
      return asRecord(JSON.parse(value))
    } catch {
      return {}
    }
  }

  return asRecord(value)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value)
}

function number(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function statusCopy(status: string): string {
  if (status === 'partial_success') {
    return '部分完成'
  }

  if (status === 'done') {
    return '分析完成'
  }

  if (['error', 'failed'].includes(status)) {
    return '分析失败'
  }

  if (['cancelled', 'canceled'].includes(status)) {
    return '已取消'
  }

  if (status === 'timeout') {
    return '等待超时'
  }

  if (status === 'queued' || status === 'pending' || status === 'submitting') {
    return '等待分析'
  }

  return '分析中'
}

function requestMode(args: unknown): string | null {
  const mode = text(asRecord(args).analysis_mode)

  return mode === 'family'
    ? '家系 Trio'
    : mode === 'phenotype_only'
      ? '仅病例'
      : mode === 'single'
        ? '单样本 VCF'
        : null
}

function moduleStatusCopy(status: string): string {
  if (['ok', 'done', 'complete', 'completed', 'success'].includes(status)) {
    return '已完成'
  }

  if (['error', 'failed', 'timeout'].includes(status)) {
    return '运行失败'
  }

  if (status === 'skipped') {
    return '已跳过'
  }

  if (['queued', 'pending', 'running'].includes(status)) {
    return '运行中'
  }

  return status || '无结果'
}

function moduleStatusTone(status: string): string {
  if (['ok', 'done', 'complete', 'completed', 'success'].includes(status)) {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  }

  if (['error', 'failed', 'timeout'].includes(status)) {
    return 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
  }

  return 'bg-(--ui-bg-tertiary) text-(--ui-text-tertiary)'
}

function moduleReadableSummary(key: ModuleKey, module: JsonRecord): string {
  const status = text(module.status).toLowerCase()
  const rawMessage = text(module.message || module.reason || module.note)

  if (key === 'medreason' && ['error', 'failed', 'timeout'].includes(status)) {
    return rawMessage.includes('langchain_openai')
      ? '服务端临床推理环境暂未就绪，本阶段没有执行。候选变异、表型和知识图结果仍然可用。'
      : '临床推理阶段未完成；这表示本阶段证据缺失，不代表患者结果为阴性。'
  }

  if (key === 'bioreason' && ['ok', 'done', 'complete', 'completed', 'success'].includes(status)) {
    return '生物学机制推理已完成，可用于辅助理解候选变异与疾病通路的关系。'
  }

  if (key === 'crossvalidation' && status === 'skipped') {
    return '由于 MedReason 没有产出最终结论，本阶段未执行交叉验证。'
  }

  if (status === 'skipped') {
    return rawMessage || '上游条件未满足，本阶段未执行。'
  }

  if (['ok', 'done', 'complete', 'completed', 'success'].includes(status)) {
    return rawMessage || '本阶段已完成。'
  }

  return rawMessage || '本阶段暂无可展示结果。'
}

function technicalModuleMessage(module: JsonRecord): string {
  return text(module.message || module.error || module.reason || module.note)
}

export const GntPipelineTool: FC<ToolCallMessagePartProps> = ({ args, isError, result, toolCallId }) => {
  const parsedResult = useMemo(() => parseResult(result), [result])
  const request = asRecord(args)
  const modeLabel = requestMode(args) || '准备中'
  const referenceGenome = text(request.reference_genome) || '自动识别'
  const currentCwd = useStore($currentCwd)
  const [snapshot, setSnapshot] = useState<GntTaskSnapshot | null>(null)
  const [fullTask, setFullTask] = useState<JsonRecord | null>(null)
  const [loadingFull, setLoadingFull] = useState(false)
  const [fullResultError, setFullResultError] = useState('')
  const [canvasBusy, setCanvasBusy] = useState(false)
  const [canvasError, setCanvasError] = useState('')
  const [retryBusy, setRetryBusy] = useState(false)
  const [retryError, setRetryError] = useState('')
  // v2: rich MedReason / BioReason / CrossValidation deep-read Canvas.
  // Bump invalidates locally cached thin v1 canvases for the same tool call.
  const canvasMarkerKey = toolCallId ? `hermes.desktop.gntCanvas.v2:${toolCallId}` : ''

  const [canvasPath, setCanvasPath] = useState<string | null>(() => {
    if (typeof window === 'undefined' || !canvasMarkerKey) {
      return null
    }

    return window.localStorage.getItem(canvasMarkerKey)
  })

  const autoCanvasAttempted = useRef(false)
  const graphFetchAttempted = useRef(false)
  const fullResultRequest = useRef<Promise<JsonRecord | null> | null>(null)
  const fullTaskRef = useRef<JsonRecord | null>(null)

  useEffect(() => {
    fullTaskRef.current = fullTask
  }, [fullTask])

  useEffect(() => {
    if (
      !toolCallId ||
      toolCallId.startsWith('live-tool:') ||
      parsedResult.status === 'done' ||
      parsedResult.status === 'error'
    ) {
      return
    }

    let active = true
    let timer: number | undefined

    const poll = async () => {
      try {
        const next = await pluginRest<GntTaskSnapshot>(
          'gnt-pipeline',
          `/tasks/by-tool-call/${encodeURIComponent(toolCallId)}`,
          { timeoutMs: 8000 }
        )

        if (!active) {
          return
        }

        setSnapshot(next)

        if (!['done', 'error', 'cancelled', 'timeout'].includes(next.status)) {
          timer = window.setTimeout(poll, 1500)
        }
      } catch {
        if (active) {
          timer = window.setTimeout(poll, 2200)
        }
      }
    }

    void poll()

    return () => {
      active = false

      if (timer !== undefined) {
        window.clearTimeout(timer)
      }
    }
  }, [parsedResult.status, toolCallId])

  const snapshotResult = asRecord(snapshot?.result)
  const snapshotIsActive = Boolean(snapshot && ['submitting', 'queued', 'pending', 'running'].includes(snapshot.status))

  const snapshotIsTerminal = Boolean(
    snapshot && ['done', 'error', 'failed', 'cancelled', 'canceled', 'timeout'].includes(snapshot.status)
  )

  const normalized = snapshotIsActive
    ? { ...parsedResult, status: snapshot?.status, stage: snapshot?.stage }
    : Object.keys(snapshotResult).length > 0 &&
        ['done', 'partial_success', 'error', 'cancelled', 'timeout'].includes(text(snapshotResult.status))
      ? snapshotResult
      : snapshotIsTerminal
        ? {
            ...parsedResult,
            error: { message: snapshot?.error },
            status: snapshot?.status
          }
        : Object.keys(parsedResult).length
          ? parsedResult
          : snapshotResult

  const status = text(normalized.status || snapshot?.status || (isError ? 'error' : 'running'))
  const done = status === 'done' || status === 'partial_success'
  const partial = status === 'partial_success'
  const failed = isError || ['error', 'failed', 'cancelled', 'canceled', 'timeout'].includes(status)
  const progress = done ? 1 : Math.max(0, Math.min(number(snapshot?.progress), 0.99))
  const summary = asRecord(normalized.summary)
  const patient = asRecord(normalized.patient)
  const modules = asRecord(summary.modules)
  const graphNodeCount = number(summary.graph_node_count)
  const graphEdgeCount = number(summary.graph_edge_count)
  const candidates = asArray(summary.candidate_variants).map(asRecord)
  const phenotypes = asArray(patient.phenotypes).map(text).filter(Boolean)
  const artifacts = asArray(normalized.artifacts).map(asRecord)

  const retryableModules = asArray(normalized.retryable_modules)
    .map(text)
    .filter(moduleKey => moduleKey && asRecord(modules[moduleKey]).retryable === true)

  const error = asRecord(normalized.error)
  const errorMessage = text(error.message || snapshot?.error)

  const fetchFullResult = useCallback(async () => {
    if (!toolCallId) {
      return null
    }

    if (fullTaskRef.current) {
      return fullTaskRef.current
    }

    if (fullResultRequest.current) {
      return fullResultRequest.current
    }

    setLoadingFull(true)
    setFullResultError('')

    const request = pluginRest<JsonRecord>(
      'gnt-pipeline',
      `/tasks/by-tool-call/${encodeURIComponent(toolCallId)}/result`,
      {
        timeoutMs: 30_000
      }
    )
      .then(next => {
        fullTaskRef.current = next
        setFullTask(next)

        return next
      })
      .catch(error => {
        const message = error instanceof Error ? error.message : '完整图谱结果读取失败。'

        setFullResultError(message)
        throw error
      })
      .finally(() => {
        setLoadingFull(false)
        fullResultRequest.current = null
      })

    fullResultRequest.current = request

    return request
  }, [toolCallId])

  const openCanvasPath = useCallback(
    async (path: string) => {
      const target = await normalizeOrLocalPreviewTarget(path, currentCwd || undefined)

      if (!target || target.previewKind !== 'canvas') {
        throw new Error('生成的 Canvas 无法通过安全预览校验。')
      }

      setCurrentSessionPreviewTarget(target, 'tool-result', path)
    },
    [currentCwd]
  )

  const createOrOpenCanvas = useCallback(async () => {
    if (!toolCallId || canvasBusy) {
      return
    }

    setCanvasBusy(true)
    setCanvasError('')

    try {
      if (canvasPath) {
        try {
          await openCanvasPath(canvasPath)

          return
        } catch {
          window.localStorage.removeItem(canvasMarkerKey)
          setCanvasPath(null)
        }
      }

      const desktop = window.hermesDesktop

      if (!desktop?.writeGntCanvas) {
        throw new Error('当前客户端尚未提供 GNT Canvas 文件写入能力。')
      }

      const workspace =
        (await desktop.sanitizeWorkspaceCwd(currentCwd || undefined).catch(() => null))?.cwd || currentCwd

      if (!workspace) {
        throw new Error('当前会话没有可写的工作区。')
      }

      let full = fullTask

      if (!full && normalized.full_result_available === true) {
        try {
          full = await fetchFullResult()
        } catch {
          // The compact, versioned result is sufficient for a truthful Canvas.
          // Full-result enrichment is best effort and must not block it.
        }
      }

      const report = buildGntCanvasReport(args, normalized, full, toolCallId)

      const written = await desktop.writeGntCanvas({
        content: buildGntResultCanvasSource(report),
        filename: gntResultCanvasFilename(toolCallId),
        workspaceRoot: workspace
      })

      setCanvasPath(written.path)
      window.localStorage.setItem(canvasMarkerKey, written.path)
      await openCanvasPath(written.path)
    } catch (error) {
      setCanvasError(error instanceof Error ? error.message : '科研 Canvas 生成失败。')
    } finally {
      setCanvasBusy(false)
    }
  }, [
    args,
    canvasBusy,
    canvasMarkerKey,
    canvasPath,
    currentCwd,
    fetchFullResult,
    fullTask,
    normalized,
    openCanvasPath,
    toolCallId
  ])

  useEffect(() => {
    if (!done || !toolCallId || canvasPath || autoCanvasAttempted.current) {
      return
    }

    autoCanvasAttempted.current = true
    void createOrOpenCanvas()
  }, [canvasPath, createOrOpenCanvas, done, toolCallId])

  useEffect(() => {
    if (!done || !toolCallId || graphNodeCount <= 0 || fullTask || graphFetchAttempted.current) {
      return
    }

    graphFetchAttempted.current = true
    void fetchFullResult().catch(() => {
      // The result card exposes a retry action. A graph fetch failure must not
      // replace or invalidate the compact pipeline result.
    })
  }, [done, fetchFullResult, fullTask, graphNodeCount, toolCallId])

  const fullResultRecord = asRecord(asRecord(fullTask).result)
  const fullResult = Object.keys(fullResultRecord).length > 0 ? fullResultRecord : asRecord(fullTask)
  const graph = useMemo(() => normalizeGntGraph(fullResult.graph), [fullResult.graph])
  const clinical = asRecord(fullResult.ir)
  const clinicalFields = asRecord(clinical.clinical)

  const retryFailedModules = useCallback(async () => {
    if (!toolCallId || retryBusy || retryableModules.length === 0) {
      return
    }

    setRetryBusy(true)
    setRetryError('')

    try {
      const next = await pluginRest<GntTaskSnapshot>(
        'gnt-pipeline',
        `/tasks/by-tool-call/${encodeURIComponent(toolCallId)}/retry`,
        {
          body: { modules: retryableModules },
          method: 'POST',
          timeoutMs: 30_000
        }
      )

      setSnapshot(next)
      setFullTask(null)
      fullTaskRef.current = null
      graphFetchAttempted.current = false
      autoCanvasAttempted.current = false
    } catch (error) {
      setRetryError(error instanceof Error ? error.message : '失败模块重试未能启动。')
    } finally {
      setRetryBusy(false)
    }
  }, [retryBusy, retryableModules, toolCallId])

  return (
    <section
      className="my-2 overflow-hidden rounded-2xl border border-(--ui-stroke-secondary) bg-[color-mix(in_srgb,var(--ui-bg-elevated)_98%,transparent)] shadow-[0_5px_16px_color-mix(in_srgb,#111827_6%,transparent)]"
      data-slot="gnt-pipeline-tool"
    >
      <header className="flex items-center gap-2.5 border-b border-(--ui-stroke-tertiary) px-3 py-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--dt-accent)_14%,transparent)] text-[var(--dt-accent)]">
          <IconDna2 aria-hidden className="size-4.5" stroke={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[0.78rem] font-semibold text-foreground">GeneT 诊断</h3>
            <span className="rounded-full bg-background/65 px-1.5 py-0.5 text-[0.58rem] text-(--ui-text-tertiary)">
              {modeLabel}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[0.63rem] text-(--ui-text-tertiary)">
            {snapshot?.stage || (done ? 'Pipeline 已生成结构化科研结果' : 'GNT Pipeline 正在处理病例与组学数据')}
          </p>
        </div>
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[0.62rem] font-medium',
            done
              ? partial
                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : failed
                ? 'bg-destructive/10 text-destructive'
                : 'bg-[color-mix(in_srgb,var(--dt-accent)_10%,transparent)] text-[var(--dt-accent)]'
          )}
        >
          {done ? (
            <CheckCircle2 className="size-3" />
          ) : failed ? (
            <AlertCircle className="size-3" />
          ) : (
            <GlyphSpinner ariaLabel="分析中" className="size-3" spinner="breathe" />
          )}
          {statusCopy(status)}
        </span>
      </header>

      {!done && !failed && (
        <div className="px-3 py-3">
          <div className="mb-2 h-1 overflow-hidden rounded-full bg-(--ui-bg-tertiary)">
            <div
              className="h-full rounded-full bg-[var(--dt-accent)] transition-[width] duration-500"
              style={{ width: `${Math.max(4, progress * 100)}%` }}
            />
          </div>
          <div className="grid grid-cols-6 gap-1">
            {STAGES.map((stage, index) => {
              const reached = progress >= index / STAGES.length

              return (
                <div className="min-w-0 text-center" key={stage}>
                  <span
                    className={cn(
                      'mx-auto mb-1 block size-1.5 rounded-full',
                      reached ? 'bg-[var(--dt-accent)]' : 'bg-(--ui-stroke-secondary)'
                    )}
                  />
                  <span className="block truncate text-[0.52rem] text-(--ui-text-tertiary)">{stage}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {failed && (
        <div className="px-3 py-3 text-[0.7rem] leading-5 text-destructive">
          {errorMessage || 'Pipeline 未能完成分析，请检查插件配置、VCF 文件和服务状态后重试。'}
        </div>
      )}

      {done && (
        <div className="grid gap-3 px-3 py-3">
          <div className="grid grid-cols-3 gap-2">
            <Metric label="候选变异" value={candidates.length} />
            <Metric label="图谱节点" value={graphNodeCount} />
            <Metric label="图谱关系" value={graphEdgeCount} />
          </div>

          {partial && (
            <div
              className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2.5 text-[0.64rem] leading-5 text-amber-800 dark:text-amber-200"
              data-slot="gnt-partial-success"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">
                  核心分析结果已生成，但部分推理模块未完成。下方候选变异与知识图仍可查看；失败模块不代表阴性结果。
                </span>
                {retryableModules.length > 0 && (
                  <Button
                    className="h-7 rounded-lg border-amber-500/25 bg-background/65 px-2.5 text-[0.6rem] text-amber-800 hover:bg-amber-500/10 dark:text-amber-200"
                    disabled={retryBusy}
                    onClick={() => void retryFailedModules()}
                    type="button"
                    variant="outline"
                  >
                    {retryBusy ? '正在重试…' : `重试 ${retryableModules.join('、')}`}
                  </Button>
                )}
              </div>
              {retryError && <p className="mt-1.5 text-destructive">{retryError}</p>}
            </div>
          )}

          <ResultSection
            className="order-3"
            index="03"
            meta={`${graphNodeCount}n · ${graphEdgeCount}e`}
            title="动态知识图"
          >
            {graph.nodes.length > 0 && <GntKnowledgeGraph graph={graph} />}

            {graphNodeCount > 0 && graph.nodes.length === 0 && loadingFull && (
              <div
                className="flex items-center gap-2 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-secondary)/35 px-3 py-3 text-[0.62rem] text-(--ui-text-tertiary)"
                data-slot="gnt-graph-loading"
              >
                <GlyphSpinner ariaLabel="读取动态知识图" className="size-3.5" spinner="breathe" />
                正在读取 {graphNodeCount} 个节点和 {graphEdgeCount} 条关系…
              </div>
            )}

            {graphNodeCount > 0 && graph.nodes.length === 0 && !loadingFull && fullResultError && (
              <div
                className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2.5"
                data-slot="gnt-graph-error"
              >
                <span className="min-w-0 flex-1 text-[0.62rem] text-destructive">
                  动态知识图读取失败：{fullResultError}
                </span>
                <Button
                  className="h-6 rounded-md px-2 text-[0.58rem]"
                  onClick={() => {
                    graphFetchAttempted.current = false
                    void fetchFullResult().catch(() => {})
                  }}
                  type="button"
                  variant="outline"
                >
                  重试
                </Button>
              </div>
            )}

            {graphNodeCount > 0 && graph.nodes.length === 0 && !loadingFull && !fullResultError && fullTask && (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2.5 text-[0.62rem] text-amber-700 dark:text-amber-300">
                完整结果标记了 {graphNodeCount} 个图谱节点，但没有返回可渲染的 nodes/edges 结构。
              </div>
            )}

            {graphNodeCount === 0 && <EmptyResult title="本次结果没有返回知识图数据" />}
          </ResultSection>

          <ResultSection className="order-1" index="01" meta={modeLabel} title="病例与表型">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl bg-(--ui-bg-secondary)/45 px-2.5 py-2 ring-1 ring-inset ring-(--ui-stroke-tertiary)">
                <div className="text-[0.56rem] text-(--ui-text-tertiary)">分析模式</div>
                <div className="mt-0.5 text-[0.66rem] font-medium text-foreground/85">{modeLabel}</div>
              </div>
              <div className="rounded-xl bg-(--ui-bg-secondary)/45 px-2.5 py-2 ring-1 ring-inset ring-(--ui-stroke-tertiary)">
                <div className="text-[0.56rem] text-(--ui-text-tertiary)">参考基因组</div>
                <div className="mt-0.5 text-[0.66rem] font-medium text-foreground/85">{referenceGenome}</div>
              </div>
            </div>

            {phenotypes.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {phenotypes.slice(0, 12).map(phenotype => (
                  <span
                    className="rounded-md bg-[color-mix(in_srgb,var(--dt-accent)_9%,transparent)] px-1.5 py-0.5 font-mono text-[0.6rem] text-[var(--dt-accent)]"
                    key={phenotype}
                  >
                    {phenotype}
                  </span>
                ))}
              </div>
            )}

            {fullTask && Object.keys(clinicalFields).length > 0 && (
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-(--ui-bg-secondary)/45 px-2.5 py-2 text-[0.62rem] ring-1 ring-inset ring-(--ui-stroke-tertiary)">
                {Object.entries(clinicalFields)
                  .slice(0, 8)
                  .map(([key, value]) => (
                    <div className="flex min-w-0 gap-1.5" key={key}>
                      <span className="shrink-0 text-(--ui-text-tertiary)">{key}</span>
                      <span className="truncate text-foreground/80">{text(value) || '—'}</span>
                    </div>
                  ))}
              </div>
            )}
          </ResultSection>

          <ResultSection className="order-2" index="02" meta={`${candidates.length} variants`} title="候选变异">
            {candidates.length > 0 ? (
              <div className="overflow-hidden rounded-lg border border-(--ui-stroke-tertiary)">
                {candidates.slice(0, 6).map((candidate, index) => (
                  <div
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-(--ui-stroke-tertiary) px-2 py-1.5 last:border-b-0"
                    key={`${text(candidate.id)}-${index}`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[0.68rem] font-medium text-foreground/90">
                        {[text(candidate.gene), text(candidate.label) || text(candidate.id)]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                      <div className="truncate text-[0.58rem] text-(--ui-text-tertiary)">{text(candidate.id)}</div>
                    </div>
                    <span className="self-center rounded-md bg-muted/55 px-1.5 py-0.5 text-[0.58rem] text-(--ui-text-secondary)">
                      {text(candidate.classification) || '待解释'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyResult title="没有返回候选变异" />
            )}
          </ResultSection>

          <ResultSection className="order-4" index="04–06" title="推理与验证">
            <div className="grid gap-2 lg:grid-cols-3">
              {MODULES.map(({ index, key, subtitle, title }) => {
                const module = asRecord(modules[key])
                const moduleStatus = text(module.status).toLowerCase()
                const technicalMessage = technicalModuleMessage(module)

                return (
                  <div
                    className="rounded-xl bg-(--ui-bg-secondary)/45 p-2.5 ring-1 ring-inset ring-(--ui-stroke-tertiary)"
                    key={key}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-[0.52rem] text-(--ui-text-quaternary)">{index}</div>
                        <div className="mt-0.5 text-[0.68rem] font-semibold text-foreground/90">{title}</div>
                        <div className="text-[0.56rem] text-(--ui-text-tertiary)">{subtitle}</div>
                      </div>
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[0.54rem] font-medium',
                          moduleStatusTone(moduleStatus)
                        )}
                      >
                        {moduleStatusCopy(moduleStatus)}
                      </span>
                    </div>
                    <p className="mt-2 text-[0.6rem] leading-4 text-(--ui-text-secondary)">
                      {moduleReadableSummary(key, module)}
                    </p>
                    {technicalMessage && ['error', 'failed', 'timeout', 'skipped'].includes(moduleStatus) && (
                      <details className="mt-2 border-t border-(--ui-stroke-tertiary) pt-1.5 text-[0.54rem] text-(--ui-text-tertiary)">
                        <summary className="cursor-pointer select-none">技术详情</summary>
                        <code className="mt-1 block wrap-anywhere rounded-md bg-background/65 px-1.5 py-1 font-mono">
                          {technicalMessage}
                        </code>
                      </details>
                    )}
                  </div>
                )
              })}
            </div>
          </ResultSection>

          {(artifacts.length > 0 || normalized.full_result_available === true) && (
            <div className="order-5 flex flex-wrap items-center gap-1.5 border-t border-(--ui-stroke-tertiary) pt-2">
              {artifacts.slice(0, 5).map((artifact, index) => (
                <span
                  className="inline-flex max-w-44 items-center gap-1 rounded-md bg-(--ui-bg-secondary)/60 px-1.5 py-1 text-[0.58rem] text-(--ui-text-secondary) ring-1 ring-inset ring-(--ui-stroke-tertiary)"
                  key={`${text(artifact.key)}-${index}`}
                  title={text(artifact.filename)}
                >
                  <Codicon name="file" size="0.65rem" />
                  <span className="truncate">{text(artifact.filename)}</span>
                </span>
              ))}
              {normalized.full_result_available === true && (
                <Button
                  className="ml-auto h-6 rounded-md px-2 text-[0.6rem]"
                  disabled={loadingFull}
                  onClick={() => void fetchFullResult()}
                  type="button"
                  variant="ghost"
                >
                  {loadingFull ? '读取中…' : fullTask ? '已载入完整结果' : '读取完整结果'}
                </Button>
              )}
            </div>
          )}

          <div className="order-6 flex flex-wrap items-center gap-2 border-t border-(--ui-stroke-tertiary) pt-2">
            <Button
              className="h-7 gap-1.5 rounded-lg bg-[color-mix(in_srgb,var(--dt-accent)_10%,transparent)] px-2.5 text-[0.62rem] font-medium text-[var(--dt-accent)] hover:bg-[color-mix(in_srgb,var(--dt-accent)_16%,transparent)]"
              disabled={canvasBusy}
              onClick={() => void createOrOpenCanvas()}
              type="button"
              variant="ghost"
            >
              <Codicon name="preview" size="0.7rem" />
              {canvasBusy ? '生成科研 Canvas…' : '打开科研 Canvas'}
            </Button>
            <span
              className={cn(
                'min-w-0 truncate text-[0.56rem]',
                canvasError ? 'text-destructive' : 'text-(--ui-text-tertiary)'
              )}
            >
              {canvasError ||
                (canvasPath ? '可视化结果已保存到当前会话工作区' : '分析完成后自动生成；不会把病例原文重复写入 Canvas')}
            </span>
          </div>

          <p className="order-6 text-[0.58rem] leading-4 text-(--ui-text-tertiary)">
            {text(normalized.clinical_notice) || '研究用途结果，不构成临床诊断；患者处置需由专业人员复核。'}
          </p>
        </div>
      )}
    </section>
  )
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-(--ui-bg-secondary)/55 px-2.5 py-2 ring-1 ring-inset ring-(--ui-stroke-tertiary)">
      <div className="text-[0.58rem] text-(--ui-text-tertiary)">{label}</div>
      <div className="mt-0.5 text-[0.9rem] font-semibold tabular-nums text-foreground">{value}</div>
    </div>
  )
}

function ResultSection({
  children,
  className,
  index,
  meta,
  title
}: {
  children: ReactNode
  className?: string
  index?: string
  meta?: string
  title: string
}) {
  return (
    <section
      className={cn('grid gap-2.5 rounded-xl border border-(--ui-stroke-tertiary) bg-background/25 p-2.5', className)}
    >
      <div className="flex items-end justify-between gap-3">
        <div>
          {index && <div className="font-mono text-[0.52rem] text-(--ui-text-quaternary)">{index}</div>}
          <h4 className="mt-0.5 text-[0.68rem] font-semibold tracking-tight text-foreground/90">{title}</h4>
        </div>
        {meta && <span className="font-mono text-[0.54rem] text-(--ui-text-tertiary)">{meta}</span>}
      </div>
      <div className="grid gap-2">{children}</div>
    </section>
  )
}

function EmptyResult({ title }: { title: string }) {
  return (
    <div className="rounded-lg border border-dashed border-(--ui-stroke-tertiary) px-3 py-4 text-center text-[0.6rem] text-(--ui-text-tertiary)">
      {title}
    </div>
  )
}
