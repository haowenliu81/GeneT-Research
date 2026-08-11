export type GntGraphNode = {
  id: string
  label: string
  properties: Record<string, unknown>
  type: string
}

export type GntGraphEdge = {
  dst: string
  properties: Record<string, unknown>
  src: string
  type: string
}

export type NormalizedGntGraph = {
  edges: GntGraphEdge[]
  nodes: GntGraphNode[]
  nodesById: Record<string, GntGraphNode>
  omittedEdges: number
  omittedNodes: number
}

export const GNT_GRAPH_COLUMNS = [
  { title: '临床 / 样本', types: ['ClinicalInfo', 'Sample', 'Patient'] },
  { title: '变异', types: ['Variant'] },
  { title: '基因 / 蛋白', types: ['Gene', 'Protein'] },
  { title: '表型', types: ['Phenotype'] },
  { title: '疾病', types: ['Disease'] },
  { title: '通路 / 证据', types: ['Pathway', 'Publication', 'ClinicalTrial'] }
] as const

/** Card accent palette aligned with the GeneT evidence-graph visual language. */
export const GNT_NODE_COLORS: Record<string, { accent: string; fill: string; soft: string }> = {
  ClinicalInfo: { accent: '#db2777', fill: '#ffffff', soft: '#fce7f3' },
  ClinicalTrial: { accent: '#64748b', fill: '#ffffff', soft: '#f1f5f9' },
  Disease: { accent: '#7c3aed', fill: '#ffffff', soft: '#f3e8ff' },
  Gene: { accent: '#2563eb', fill: '#ffffff', soft: '#dbeafe' },
  Pathway: { accent: '#0d9488', fill: '#ffffff', soft: '#ccfbf1' },
  Patient: { accent: '#db2777', fill: '#ffffff', soft: '#fce7f3' },
  Phenotype: { accent: '#0f766e', fill: '#ffffff', soft: '#ccfbf1' },
  Protein: { accent: '#475569', fill: '#ffffff', soft: '#f1f5f9' },
  Publication: { accent: '#4b5563', fill: '#ffffff', soft: '#f3f4f6' },
  Sample: { accent: '#db2777', fill: '#ffffff', soft: '#fce7f3' },
  Variant: { accent: '#d97706', fill: '#ffffff', soft: '#fef3c7' }
}

export const GNT_EDGE_META: Record<string, { color: string; label: string }> = {
  carries_variant: { color: '#db2777', label: '携带变异' },
  disease_studied_by_trial: { color: '#64748b', label: '试验研究' },
  gene_associated_phenotype: { color: '#0f766e', label: '基因关联表型' },
  gene_disease_validity: { color: '#7c3aed', label: '临床吻合' },
  gene_encodes_protein: { color: '#64748b', label: '编码蛋白' },
  gene_participates_pathway: { color: '#0d9488', label: '参与通路' },
  has_phenotype: { color: '#14b8a6', label: '存在体征' },
  located_in_gene: { color: '#2563eb', label: '定位于基因' },
  variant_pathogenicity_for_disease: { color: '#6366f1', label: 'ClinVar 致病性' }
}

const PATH_EDGE_TYPES = new Set(Object.keys(GNT_EDGE_META))
const MAX_GRAPH_NODES = 240
const MAX_GRAPH_EDGES = 600

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

function text(value: unknown, limit = 500): string {
  const normalized = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim()

  return normalized.slice(0, limit)
}

export function normalizeGntGraph(value: unknown): NormalizedGntGraph {
  const graph = asRecord(value)
  const rawNodes = graph.nodes

  const nodeEntries: Array<[string, unknown]> = Array.isArray(rawNodes)
    ? rawNodes.map((node, index) => [String(index), node])
    : Object.entries(asRecord(rawNodes))

  const totalNodes = nodeEntries.length
  const nodes: GntGraphNode[] = []
  const seen = new Set<string>()

  for (const [fallbackId, raw] of nodeEntries) {
    if (nodes.length >= MAX_GRAPH_NODES) {
      break
    }

    const node = asRecord(raw)
    const id = text(node.id || fallbackId, 240)

    if (!id || seen.has(id)) {
      continue
    }

    seen.add(id)
    nodes.push({
      id,
      label: text(node.label || id, 300) || id,
      properties: asRecord(node.properties || node.props),
      type: text(node.type || 'Other', 80) || 'Other'
    })
  }

  const nodeIds = new Set(nodes.map(node => node.id))
  const rawEdges = Array.isArray(graph.edges) ? graph.edges : []
  const totalEdges = rawEdges.length
  const edges: GntGraphEdge[] = []

  for (const raw of rawEdges) {
    if (edges.length >= MAX_GRAPH_EDGES) {
      break
    }

    const edge = asRecord(raw)
    const src = text(edge.src || edge.from || edge.source, 240)
    const dst = text(edge.dst || edge.to || edge.target, 240)
    const type = text(edge.type || edge.label || 'related_to', 120) || 'related_to'

    if (!src || !dst || !nodeIds.has(src) || !nodeIds.has(dst)) {
      continue
    }

    edges.push({
      dst,
      properties: asRecord(edge.properties || edge.props),
      src,
      type
    })
  }

  return {
    edges,
    nodes,
    nodesById: Object.fromEntries(nodes.map(node => [node.id, node])),
    omittedEdges: Math.max(0, totalEdges - edges.length),
    omittedNodes: Math.max(0, totalNodes - nodes.length)
  }
}

export function graphColumnForType(type: string): number {
  const index = GNT_GRAPH_COLUMNS.findIndex(column => column.types.some(candidate => candidate === type))

  return index >= 0 ? index : 2
}

function endPriority(type?: string): number {
  const priorities: Record<string, number> = {
    Disease: 0,
    Phenotype: 1,
    Pathway: 2,
    Publication: 3,
    Gene: 4,
    Protein: 5,
    Variant: 6,
    ClinicalInfo: 7,
    Sample: 7
  }

  return type == null ? 10 : (priorities[type] ?? 9)
}

function longestFrom(
  id: string,
  adjacency: Record<string, string[]>,
  nodesById: Record<string, GntGraphNode>,
  memo: Record<string, string[]>,
  visiting: Set<string>,
  prioritizeEnd: boolean
): string[] {
  if (memo[id]) {
    return memo[id]
  }

  if (visiting.has(id)) {
    return [id]
  }

  visiting.add(id)
  let best = [id]

  for (const next of adjacency[id] || []) {
    const candidate = [id, ...longestFrom(next, adjacency, nodesById, memo, visiting, prioritizeEnd)]

    if (
      candidate.length > best.length ||
      (prioritizeEnd &&
        candidate.length === best.length &&
        endPriority(nodesById[candidate.at(-1) || '']?.type) < endPriority(nodesById[best.at(-1) || '']?.type))
    ) {
      best = candidate
    }
  }

  visiting.delete(id)
  memo[id] = best

  return best
}

export function longestGntGraphChain(graph: NormalizedGntGraph, id: string): string[] {
  const forward: Record<string, string[]> = {}
  const reverse: Record<string, string[]> = {}

  for (const edge of graph.edges.filter(candidate => PATH_EDGE_TYPES.has(candidate.type))) {
    const forwardEdges = (forward[edge.src] ||= [])
    const reverseEdges = (reverse[edge.dst] ||= [])

    forwardEdges.push(edge.dst)
    reverseEdges.push(edge.src)
  }

  const after = longestFrom(id, forward, graph.nodesById, {}, new Set(), true)
  const before = longestFrom(id, reverse, graph.nodesById, {}, new Set(), false).slice().reverse()

  return [...before, ...after.slice(1)]
}

export function gntGraphPathEdges(graph: NormalizedGntGraph, ids: string[]): GntGraphEdge[] {
  const edges: GntGraphEdge[] = []

  for (let index = 0; index < ids.length - 1; index += 1) {
    const left = ids[index]
    const right = ids[index + 1]

    const edge =
      graph.edges.find(candidate => candidate.src === left && candidate.dst === right) ||
      graph.edges.find(candidate => candidate.src === right && candidate.dst === left)

    if (edge) {
      edges.push(edge)
    }
  }

  return edges
}

export function gntGraphEdgeKey(edge: GntGraphEdge): string {
  return `${edge.src}|${edge.dst}|${edge.type}`
}

export function gntGraphEdgeLabel(edge: GntGraphEdge): string {
  const confidence = asRecord(edge.properties.confidence)
  const classification = asRecord(confidence.classification)
  const evidence = asRecord(edge.properties.evidence)

  const detail = text(
    classification.value ||
      confidence.tier ||
      edge.properties.clinvar ||
      edge.properties.label ||
      evidence.strength ||
      edge.properties.strength,
    100
  )

  const label = GNT_EDGE_META[edge.type]?.label || edge.type

  return detail ? `${label} · ${detail}` : label
}

/** Compact relationship caption drawn on the curve itself. */
export function gntGraphEdgeCaption(edge: GntGraphEdge): string {
  const confidence = asRecord(edge.properties.confidence)
  const classification = asRecord(confidence.classification)
  const detail = text(classification.value || confidence.tier || edge.properties.clinvar, 40).toLowerCase()

  if (edge.type === 'has_phenotype') {
    return '存在体征'
  }

  if (edge.type === 'variant_pathogenicity_for_disease') {
    if (detail.includes('pathogenic') && detail.includes('likely')) {
      return 'ClinVar LP'
    }

    if (detail.includes('pathogenic')) {
      return 'ClinVar P'
    }

    return text(GNT_EDGE_META[edge.type]?.label || 'ClinVar', 18)
  }

  if (edge.type === 'gene_disease_validity') {
    if (detail.includes('partial') || detail.includes('部分')) {
      return '部分吻合'
    }

    return '临床吻合'
  }

  return text(GNT_EDGE_META[edge.type]?.label || edge.type, 18)
}

export function gntGraphNodeColors(type: string): { accent: string; fill: string; soft: string } {
  return GNT_NODE_COLORS[type] || { accent: '#64748b', fill: '#ffffff', soft: '#f1f5f9' }
}

export function gntGraphNodeKindLabel(type: string): string {
  const labels: Record<string, string> = {
    ClinicalInfo: 'SAMPLE',
    ClinicalTrial: 'TRIAL',
    Disease: 'DISEASE',
    Gene: 'GENE',
    Pathway: 'PATHWAY',
    Patient: 'SAMPLE',
    Phenotype: 'PHENOTYPE',
    Protein: 'PROTEIN',
    Publication: 'PUB',
    Sample: 'SAMPLE',
    Variant: 'VARIANT'
  }

  return labels[type] || type.toUpperCase()
}

function genomicsProps(properties: Record<string, unknown>): Record<string, unknown> {
  return asRecord(properties.genomics_37 || properties.GRCh37 || properties.genomics_38 || properties.GRCh38)
}

function proteinChange(hgvsp: string): string {
  const match = hgvsp.match(/p\.([A-Za-z0-9_*?=]+)/)

  return match ? `p.${match[1]}` : text(hgvsp, 40)
}

export function gntGraphNodeTitle(node: GntGraphNode): string {
  const properties = node.properties
  const genomics = genomicsProps(properties)

  if (node.type === 'Variant') {
    const symbol = text(genomics.Symbol || genomics.Gene || properties.gene_symbol, 40)
    const protein = text(genomics.HGVSp || properties.HGVSp || properties.hgvsp, 80)
    const change = protein ? proteinChange(protein) : ''

    if (symbol && change) {
      return `${symbol} ${change}`
    }

    if (change) {
      return change
    }
  }

  if (node.type === 'Phenotype') {
    return text(properties.name || node.label, 80) || node.label
  }

  if (node.type === 'Disease') {
    return text(properties.name || node.label, 80) || node.label
  }

  if (['ClinicalInfo', 'Sample', 'Patient'].includes(node.type)) {
    const role = text(properties.role || properties.sample_role, 40)
    const cleaned = node.label.replace(/^临床信息[:：]\s*/u, '')

    return role ? `${role} (${cleaned})` : cleaned || node.label
  }

  return node.label
}

export function gntGraphNodeSubtitle(node: GntGraphNode): string {
  const properties = node.properties
  const genomics = genomicsProps(properties)

  if (node.type === 'Variant') {
    return (
      text(genomics.Consequence || properties.consequence || genomics.IMPACT || properties.impact, 48) ||
      text(genomics.CLNSIG || properties.classification || properties.clinical_significance, 48)
    )
  }

  if (node.type === 'Phenotype') {
    const hpo = text(properties.hpo || properties.hpo_id || properties.HPO || node.id, 40)

    return hpo.toUpperCase().startsWith('HP') ? hpo : hpo ? `HP:${hpo}` : ''
  }

  if (node.type === 'Disease') {
    return text(
      properties.mondo ||
        properties.MONDO ||
        properties.primary_id ||
        properties.omim ||
        asRecord(properties.xrefs).MONDO ||
        asRecord(properties.xrefs).OMIM,
      48
    )
  }

  if (node.type === 'Gene') {
    return text(properties.hgnc || properties.symbol || properties.name, 48)
  }

  if (node.type === 'ClinicalTrial') {
    return text(properties.nct || properties.phase, 48)
  }

  if (['ClinicalInfo', 'Sample', 'Patient'].includes(node.type)) {
    return text(properties.sex || properties.age_of_onset || properties.sample_id, 48)
  }

  return ''
}

export function gntGraphNodeBadge(
  node: GntGraphNode
): { label: string; tone: 'high' | 'moderate' | 'low' | 'info' } | null {
  const genomics = genomicsProps(node.properties)
  const impact = text(genomics.IMPACT || node.properties.impact || node.properties.severity, 24).toUpperCase()

  if (!impact) {
    const classification = text(
      node.properties.classification || node.properties.clinical_significance || genomics.CLNSIG,
      40
    ).toLowerCase()

    if (classification.includes('pathogenic') && !classification.includes('likely')) {
      return { label: 'P', tone: 'high' }
    }

    if (classification.includes('likely pathogenic')) {
      return { label: 'LP', tone: 'moderate' }
    }

    return null
  }

  if (impact === 'HIGH') {
    return { label: 'HIGH', tone: 'high' }
  }

  if (impact === 'MODERATE') {
    return { label: 'MODERATE', tone: 'moderate' }
  }

  if (impact === 'LOW' || impact === 'MODIFIER') {
    return { label: impact, tone: 'low' }
  }

  return { label: impact, tone: 'info' }
}

export function gntGraphScalarProperties(value: unknown): Array<[string, string]> {
  const result: Array<[string, string]> = []

  const visit = (item: unknown, prefix: string, depth: number) => {
    if (result.length >= 12) {
      return
    }

    if (['string', 'number', 'boolean'].includes(typeof item)) {
      const normalized = text(item, 300)

      if (prefix && normalized) {
        result.push([text(prefix, 120), normalized])
      }

      return
    }

    if (depth >= 3) {
      return
    }

    for (const [key, nested] of Object.entries(asRecord(item))) {
      visit(nested, prefix ? `${prefix}.${text(key, 48)}` : text(key, 48), depth + 1)

      if (result.length >= 12) {
        break
      }
    }
  }

  visit(value, '', 0)

  return result
}
