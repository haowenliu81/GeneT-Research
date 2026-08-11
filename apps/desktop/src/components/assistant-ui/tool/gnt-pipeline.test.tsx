import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { ComponentType } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { $currentCwd } from '@/store/session'

import { GntPipelineTool } from './gnt-pipeline'

const { normalizeOrLocalPreviewTarget, pluginRest, setCurrentSessionPreviewTarget } = vi.hoisted(() => ({
  normalizeOrLocalPreviewTarget: vi.fn(),
  pluginRest: vi.fn(),
  setCurrentSessionPreviewTarget: vi.fn()
}))

vi.mock('@/hermes', () => ({
  pluginRest
}))

vi.mock('@/lib/local-preview', () => ({
  normalizeOrLocalPreviewTarget
}))

vi.mock('@/store/preview', () => ({
  setCurrentSessionPreviewTarget
}))

describe('GntPipelineTool Canvas handoff', () => {
  const writeGntCanvas = vi.fn()
  const sanitizeWorkspaceCwd = vi.fn()

  beforeEach(() => {
    window.localStorage.clear()
    $currentCwd.set('/work')
    writeGntCanvas.mockResolvedValue({ path: '/work/.hermes/canvases/gnt-result-tool-1.canvas.tsx' })
    sanitizeWorkspaceCwd.mockResolvedValue({ cwd: '/work', sanitized: false })
    pluginRest.mockRejectedValue(new Error('task snapshot is not ready'))
    normalizeOrLocalPreviewTarget.mockResolvedValue({
      canvasId: 'gnt-result',
      kind: 'file',
      label: 'gnt-result-tool-1.canvas.tsx',
      path: '/work/.hermes/canvases/gnt-result-tool-1.canvas.tsx',
      previewKind: 'canvas',
      source: '/work/.hermes/canvases/gnt-result-tool-1.canvas.tsx',
      url: 'file:///cache/gnt-result/index.html'
    })
    Object.defineProperty(window, 'hermesDesktop', {
      configurable: true,
      value: {
        sanitizeWorkspaceCwd,
        writeGntCanvas
      }
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('renders an initializing card and begins recovery polling before structured args arrive', async () => {
    const props = {
      args: {},
      isError: false,
      result: undefined,
      toolCallId: 'tool-live-1'
    }

    const Component = GntPipelineTool as ComponentType<typeof props>
    const view = render(<Component {...props} />)

    expect(view.getByText('GeneT 诊断')).toBeTruthy()
    expect(view.getByText('准备中')).toBeTruthy()
    expect(view.getByText('分析中')).toBeTruthy()

    await waitFor(() =>
      expect(pluginRest).toHaveBeenCalledWith('gnt-pipeline', '/tasks/by-tool-call/tool-live-1', { timeoutMs: 8000 })
    )
  })

  it('generates and opens once, then respects the persisted close/open marker after remount', async () => {
    const props = {
      args: {
        analysis_mode: 'single',
        case_text: '进行性肌无力',
        files: [{ role: 'vcf', workspace_ref: '@file:/work/sample.vcf.gz' }],
        reference_genome: 'GRCh38'
      },
      isError: false,
      result: JSON.stringify({
        clinical_notice: '研究用途',
        full_result_available: false,
        patient: { phenotypes: ['HP:0003323'] },
        pipeline_task_id: 'pipeline-1',
        schema_version: 'tool-result-v1',
        status: 'done',
        summary: { candidate_variants: [], graph_edge_count: 0, graph_node_count: 0, modules: {} }
      }),
      toolCallId: 'tool-1'
    }

    const Component = GntPipelineTool as ComponentType<typeof props>
    const first = render(<Component {...props} />)

    await waitFor(() => expect(writeGntCanvas).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(setCurrentSessionPreviewTarget).toHaveBeenCalledTimes(1))
    expect(window.localStorage.getItem('hermes.desktop.gntCanvas.v1:tool-1')).toContain('gnt-result-tool-1')

    first.unmount()
    render(<Component {...props} />)

    await new Promise(resolve => window.setTimeout(resolve, 20))
    expect(writeGntCanvas).toHaveBeenCalledTimes(1)
    expect(setCurrentSessionPreviewTarget).toHaveBeenCalledTimes(1)
  })

  it('loads the full result and renders its dynamic knowledge graph', async () => {
    pluginRest.mockResolvedValue({
      result: {
        graph: {
          edges: [
            { dst: 'variant', src: 'patient', type: 'carries_variant' },
            { dst: 'gene', src: 'variant', type: 'located_in_gene' },
            { dst: 'disease', src: 'gene', type: 'gene_disease_validity' }
          ],
          nodes: {
            disease: { id: 'disease', label: 'ALS', type: 'Disease' },
            gene: { id: 'gene', label: 'PFN1', type: 'Gene' },
            patient: { id: 'patient', label: 'patient_001', type: 'ClinicalInfo' },
            variant: { id: 'variant', label: 'PFN1 p.Met114Thr', type: 'Variant' }
          }
        }
      },
      status: 'done',
      tool_call_id: 'tool-graph'
    })

    const props = {
      args: {
        analysis_mode: 'single',
        case_text: '进行性肌无力',
        files: [{ role: 'vcf', workspace_ref: '@file:/work/sample.vcf.gz' }]
      },
      isError: false,
      result: JSON.stringify({
        full_result_available: true,
        patient: { phenotypes: ['HP:0003323'] },
        schema_version: 'tool-result-v1',
        status: 'done',
        summary: { candidate_variants: [], graph_edge_count: 3, graph_node_count: 4, modules: {} }
      }),
      toolCallId: 'tool-graph'
    }

    const Component = GntPipelineTool as ComponentType<typeof props>
    const view = render(<Component {...props} />)

    await waitFor(() => expect(view.getByLabelText('动态知识图，4 个节点，3 条关系')).toBeTruthy())
    expect(pluginRest).toHaveBeenCalledWith('gnt-pipeline', '/tasks/by-tool-call/tool-graph/result', {
      timeoutMs: 30_000
    })
  })

  it('keeps usable results visible when one inference module only partially succeeds', async () => {
    const props = {
      args: {
        analysis_mode: 'single',
        case_text: '进行性肌无力',
        files: [{ role: 'vcf', workspace_ref: '@file:/work/sample.vcf' }]
      },
      isError: false,
      result: JSON.stringify({
        clinical_notice: '研究用途',
        full_result_available: false,
        patient: { phenotypes: ['HP:0003323'] },
        retryable_modules: ['medreason'],
        schema_version: 'tool-result-v1',
        status: 'partial_success',
        summary: {
          candidate_variants: [{ gene: 'PFN1', id: 'variant-1', label: 'p.Met114Thr' }],
          failed_modules: ['medreason'],
          graph_edge_count: 0,
          graph_node_count: 1,
          modules: {
            bioreason: { status: 'ok' },
            crossvalidation: { status: 'skipped' },
            medreason: { message: "No module named 'langchain_openai'", status: 'error' }
          }
        }
      }),
      toolCallId: 'tool-partial'
    }

    const Component = GntPipelineTool as ComponentType<typeof props>
    const view = render(<Component {...props} />)

    expect(view.getByText('部分完成')).toBeTruthy()
    expect(view.getByText(/核心分析结果已生成/)).toBeTruthy()
    expect(view.getByText(/PFN1 · p.Met114Thr/)).toBeTruthy()
    expect(view.getByText('01')).toBeTruthy()
    expect(view.getByText('病例与表型')).toBeTruthy()
    expect(view.getByText('02')).toBeTruthy()
    expect(view.getByText('03')).toBeTruthy()
    expect(view.getByText('04–06')).toBeTruthy()
    expect(view.getByText('推理与验证')).toBeTruthy()
    expect(view.getByText('运行失败')).toBeTruthy()
    expect(view.getByText(/服务端临床推理环境暂未就绪/)).toBeTruthy()
    expect(view.getByText("No module named 'langchain_openai'")).toBeTruthy()
    expect(view.queryByRole('button', { name: '重试 medreason' })).toBeNull()
    await waitFor(() => expect(writeGntCanvas).toHaveBeenCalledTimes(1))
  })

  it('starts a targeted retry for failed modules without resubmitting the VCF', async () => {
    pluginRest.mockImplementation((_pluginId, _path, options) => {
      if (options?.method === 'POST') {
        return Promise.resolve({
          progress: 0,
          schema_version: 'task-v1',
          stage: '等待重试：medreason',
          status: 'queued',
          tool_call_id: 'tool-retry'
        })
      }

      return Promise.reject(new Error('poll later'))
    })

    const props = {
      args: {
        analysis_mode: 'single',
        case_text: '进行性肌无力',
        files: [{ role: 'vcf', workspace_ref: '@file:/work/sample.vcf' }]
      },
      isError: false,
      result: JSON.stringify({
        full_result_available: false,
        schema_version: 'tool-result-v1',
        status: 'partial_success',
        retryable_modules: ['medreason'],
        summary: {
          candidate_variants: [],
          graph_edge_count: 0,
          graph_node_count: 0,
          modules: { medreason: { retryable: true, status: 'error' } }
        }
      }),
      toolCallId: 'tool-retry'
    }

    const Component = GntPipelineTool as ComponentType<typeof props>
    const view = render(<Component {...props} />)

    fireEvent.click(view.getByRole('button', { name: '重试 medreason' }))

    await waitFor(() =>
      expect(pluginRest).toHaveBeenCalledWith('gnt-pipeline', '/tasks/by-tool-call/tool-retry/retry', {
        body: { modules: ['medreason'] },
        method: 'POST',
        timeoutMs: 30_000
      })
    )
    await waitFor(() => expect(view.getByText('等待分析')).toBeTruthy())
  })
})
