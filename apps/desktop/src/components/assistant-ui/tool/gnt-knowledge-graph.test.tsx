import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { computeFitScale } from '@/components/ui/use-zoom-pan'
import { normalizeGntGraph } from '@/lib/gnt-graph'

import { GntKnowledgeGraph } from './gnt-knowledge-graph'

const graph = normalizeGntGraph({
  edges: [
    { dst: 'variant', src: 'patient', type: 'carries_variant' },
    { dst: 'gene', src: 'variant', type: 'located_in_gene' },
    {
      dst: 'disease',
      properties: { confidence: { classification: { value: 'Strong' } } },
      src: 'gene',
      type: 'gene_disease_validity'
    }
  ],
  nodes: {
    disease: { id: 'disease', label: '肌萎缩侧索硬化', properties: { mondo: 'MONDO:0004976' }, type: 'Disease' },
    gene: { id: 'gene', label: 'PFN1', properties: { symbol: 'PFN1' }, type: 'Gene' },
    patient: { id: 'patient', label: 'patient_001', properties: { sex: 'male' }, type: 'ClinicalInfo' },
    variant: {
      id: 'variant',
      label: 'PFN1 p.Met114Thr',
      properties: { classification: 'Likely pathogenic' },
      type: 'Variant'
    }
  }
})

describe('GntKnowledgeGraph', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        callback: ResizeObserverCallback

        constructor(callback: ResizeObserverCallback) {
          this.callback = callback
        }

        observe(target: Element) {
          Object.defineProperty(target, 'getBoundingClientRect', {
            configurable: true,
            value: () => ({
              width: 400,
              height: 320,
              top: 0,
              left: 0,
              bottom: 320,
              right: 400,
              x: 0,
              y: 0,
              toJSON: () => ({})
            })
          })
          this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver)
        }

        unobserve() {}

        disconnect() {}
      }
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders the complete node and edge structure', () => {
    const view = render(<GntKnowledgeGraph graph={graph} />)

    expect(view.container.querySelectorAll('[data-node-id]')).toHaveLength(4)
    expect(view.container.querySelectorAll('[data-edge-key]')).toHaveLength(3)
    expect(view.getByLabelText('动态知识图，4 个节点，3 条关系')).toBeTruthy()
  })

  it('shows node details on click and a deterministic reasoning path on double click', () => {
    const view = render(<GntKnowledgeGraph graph={graph} />)
    const variant = view.container.querySelector('[data-node-id="variant"]')

    expect(variant).toBeTruthy()
    fireEvent.click(variant!)
    expect(view.getByText('classification')).toBeTruthy()
    expect(view.getAllByText('Likely pathogenic').length).toBeGreaterThan(0)

    fireEvent.doubleClick(variant!)
    expect(view.getByText('推理路径')).toBeTruthy()
    expect(view.getAllByText('肌萎缩侧索硬化').length).toBeGreaterThan(1)
  })

  it('shows structured relationship evidence when an edge is selected', () => {
    const view = render(<GntKnowledgeGraph graph={graph} />)
    const edge = view.container.querySelector('[data-edge-key="gene|disease|gene_disease_validity"]')

    expect(edge).toBeTruthy()
    fireEvent.click(edge!)
    expect(view.getAllByText('临床吻合 · Strong').length).toBeGreaterThan(1)
    expect(view.getByText('confidence.classification.value')).toBeTruthy()
  })

  it('makes the inline viewport zoomable and auto-fits the full graph on first paint', () => {
    const view = render(<GntKnowledgeGraph graph={graph} />)
    const viewport = view.container.querySelector('[data-slot="gnt-graph-viewport"]')

    expect(viewport).toBeTruthy()
    expect(view.container.querySelector('[data-slot="gnt-graph-content-zoom"]')).toBeTruthy()
    expect(view.getByLabelText('放大图谱内容')).toBeTruthy()
    expect(view.getByLabelText('缩小图谱内容')).toBeTruthy()
    expect(view.getByLabelText('适配图谱全貌')).toBeTruthy()

    // Graph layout is wider than the 400px mock viewport, so first paint must shrink.
    const zoom = Number(viewport!.getAttribute('data-zoom'))
    expect(zoom).toBeGreaterThan(0)
    expect(zoom).toBeLessThan(1)
    // 4 columns × 200px + 3 gaps × 128px + padding 72 = 1256; height floor 300
    expect(computeFitScale(1256, 300, 376, 296)).toBeCloseTo(zoom, 2)
  })

  it('renders card-style nodes and on-curve edge captions', () => {
    const rich = normalizeGntGraph({
      edges: [
        { dst: 'phenotype', src: 'patient', type: 'has_phenotype' },
        {
          dst: 'disease',
          properties: { confidence: { classification: { value: 'Strong' } } },
          src: 'gene',
          type: 'gene_disease_validity'
        }
      ],
      nodes: {
        disease: {
          id: 'disease',
          label: 'familial hypercholesterolemia',
          properties: { mondo: 'MONDO:0007750', name: 'familial hypercholesterolemia' },
          type: 'Disease'
        },
        gene: { id: 'gene', label: 'LDLR', properties: { symbol: 'LDLR' }, type: 'Gene' },
        patient: { id: 'patient', label: '临床信息:93', properties: {}, type: 'ClinicalInfo' },
        phenotype: {
          id: 'phenotype',
          label: 'Hyperlipidemia',
          properties: { hpo: 'HP:0003077', name: 'Hyperlipidemia' },
          type: 'Phenotype'
        },
        variant: {
          id: 'variant',
          label: 'LDLR',
          properties: {
            GRCh37: { Consequence: 'missense_variant', HGVSp: 'p.His583Tyr', IMPACT: 'MODERATE', Symbol: 'LDLR' }
          },
          type: 'Variant'
        }
      }
    })

    const view = render(<GntKnowledgeGraph graph={rich} />)

    expect(view.container.querySelector('[data-node-kind="SAMPLE"]')).toBeTruthy()
    expect(view.container.querySelector('[data-node-kind="VARIANT"]')).toBeTruthy()
    expect(view.container.querySelector('[data-node-badge="variant"]')?.textContent).toBe('MODERATE')
    expect(view.container.querySelector('[data-node-subtitle="phenotype"]')?.textContent).toContain('HP:0003077')
    expect(view.getByText('LDLR p.His583Tyr')).toBeTruthy()
    expect(view.container.querySelector('[data-edge-caption="patient|phenotype|has_phenotype"]')?.textContent).toBe(
      '存在体征'
    )
    expect(view.container.querySelector('[data-edge-caption="gene|disease|gene_disease_validity"]')?.textContent).toBe(
      '临床吻合'
    )
  })

  it('exposes content zoom controls in the resizable graph window', () => {
    const view = render(<GntKnowledgeGraph graph={graph} />)

    expect(view.getByLabelText('调整知识图高度')).toBeTruthy()
    fireEvent.click(view.getByRole('button', { name: /缩放窗口/ }))
    expect(view.getByText(/滚轮缩放内容/)).toBeTruthy()
    expect(view.container.ownerDocument.querySelectorAll('[data-slot="gnt-graph-window-resize"]')).toHaveLength(8)
    expect(
      view.container.ownerDocument.querySelectorAll('[data-slot="gnt-graph-content-zoom"]').length
    ).toBeGreaterThan(0)
  })
})
