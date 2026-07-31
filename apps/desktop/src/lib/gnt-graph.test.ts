import { describe, expect, it } from 'vitest'

import { gntGraphPathEdges, longestGntGraphChain, normalizeGntGraph } from './gnt-graph'

describe('GNT knowledge graph model', () => {
  const graph = normalizeGntGraph({
    nodes: {
      patient: { id: 'patient', label: '先证者', type: 'ClinicalInfo' },
      variant: { id: 'variant', label: 'PFN1 p.Met114Thr', type: 'Variant' },
      gene: { id: 'gene', label: 'PFN1', type: 'Gene' },
      disease: { id: 'disease', label: 'ALS', type: 'Disease' }
    },
    edges: [
      { dst: 'variant', src: 'patient', type: 'carries_variant' },
      { dst: 'gene', src: 'variant', type: 'located_in_gene' },
      { dst: 'disease', src: 'gene', type: 'gene_disease_validity' },
      { dst: 'missing', src: 'gene', type: 'related_to' }
    ]
  })

  it('normalizes object nodes and drops dangling edges', () => {
    expect(graph.nodes).toHaveLength(4)
    expect(graph.edges).toHaveLength(3)
    expect(graph.nodesById.variant.label).toBe('PFN1 p.Met114Thr')
  })

  it('finds the deterministic end-to-end reasoning path', () => {
    expect(longestGntGraphChain(graph, 'variant')).toEqual(['patient', 'variant', 'gene', 'disease'])
    expect(gntGraphPathEdges(graph, ['patient', 'variant', 'gene', 'disease'])).toHaveLength(3)
  })

  it('accepts array nodes and from/to edge aliases', () => {
    const aliases = normalizeGntGraph({
      edges: [{ from: 'a', label: 'supports', to: 'b' }],
      nodes: [
        { id: 'a', label: 'A', type: 'Gene' },
        { id: 'b', label: 'B', type: 'Disease' }
      ]
    })

    expect(aliases.edges[0]).toMatchObject({ dst: 'b', src: 'a', type: 'supports' })
  })
})
