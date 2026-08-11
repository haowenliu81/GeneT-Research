import {
  gntGraphEdgeCaption,
  gntGraphNodeBadge,
  gntGraphNodeSubtitle,
  gntGraphNodeTitle,
  gntGraphPathEdges,
  longestGntGraphChain,
  normalizeGntGraph
} from './gnt-graph'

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

  it('derives card titles, subtitles, badges, and edge captions for the evidence visual language', () => {
    const variant = {
      id: 'v1',
      label: 'LDLR',
      properties: {
        GRCh37: { Consequence: 'stop_gained', HGVSp: 'NP_000.1:p.Arg264Ter', IMPACT: 'HIGH', Symbol: 'FUCA1' }
      },
      type: 'Variant'
    }

    const phenotype = {
      id: 'hp1',
      label: 'angiokeratoma',
      properties: { hpo: 'HP:0001014', name: '血管角皮瘤' },
      type: 'Phenotype'
    }

    expect(gntGraphNodeTitle(variant)).toBe('FUCA1 p.Arg264Ter')
    expect(gntGraphNodeSubtitle(variant)).toBe('stop_gained')
    expect(gntGraphNodeBadge(variant)).toEqual({ label: 'HIGH', tone: 'high' })
    expect(gntGraphNodeTitle(phenotype)).toBe('血管角皮瘤')
    expect(gntGraphNodeSubtitle(phenotype)).toBe('HP:0001014')
    expect(gntGraphEdgeCaption({ dst: 'hp1', properties: {}, src: 'p1', type: 'has_phenotype' })).toBe('存在体征')
    expect(
      gntGraphEdgeCaption({
        dst: 'd1',
        properties: { confidence: { classification: { value: 'Strong' } } },
        src: 'g1',
        type: 'gene_disease_validity'
      })
    ).toBe('临床吻合')
  })
})
