import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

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
  afterEach(cleanup)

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
    expect(view.getByText('Likely pathogenic')).toBeTruthy()

    fireEvent.doubleClick(variant!)
    expect(view.getByText('推理路径')).toBeTruthy()
    expect(view.getAllByText('肌萎缩侧索硬化').length).toBeGreaterThan(1)
  })

  it('shows structured relationship evidence when an edge is selected', () => {
    const view = render(<GntKnowledgeGraph graph={graph} />)
    const edge = view.container.querySelector('[data-edge-key="gene|disease|gene_disease_validity"]')

    expect(edge).toBeTruthy()
    fireEvent.click(edge!)
    expect(view.getAllByText('基因–疾病效度 · Strong').length).toBeGreaterThan(1)
    expect(view.getByText('confidence.classification.value')).toBeTruthy()
  })
})
