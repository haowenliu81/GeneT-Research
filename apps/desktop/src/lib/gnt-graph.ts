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
  { title: '疾病', types: ['Disease'] },
  { title: '表型', types: ['Phenotype'] },
  { title: '通路 / 证据', types: ['Pathway', 'Publication'] }
] as const

export const GNT_NODE_COLORS: Record<string, { fill: string; stroke: string }> = {
  ClinicalInfo: { fill: '#f5f5f4', stroke: '#78716c' },
  Disease: { fill: '#ede9fe', stroke: '#7c3aed' },
  Gene: { fill: '#dbeafe', stroke: '#2563eb' },
  Pathway: { fill: '#ccfbf1', stroke: '#0d9488' },
  Patient: { fill: '#fce7f3', stroke: '#db2777' },
  Phenotype: { fill: '#fae8ff', stroke: '#c026d3' },
  Protein: { fill: '#f1f5f9', stroke: '#64748b' },
  Publication: { fill: '#f3f4f6', stroke: '#4b5563' },
  Sample: { fill: '#fce7f3', stroke: '#db2777' },
  Variant: { fill: '#fef3c7', stroke: '#d97706' }
}

export const GNT_EDGE_META: Record<string, { color: string; label: string }> = {
  carries_variant: { color: '#db2777', label: '携带变异' },
  gene_associated_phenotype: { color: '#a855f7', label: '基因关联表型' },
  gene_disease_validity: { color: '#16a34a', label: '基因–疾病效度' },
  gene_encodes_protein: { color: '#64748b', label: '编码蛋白' },
  gene_participates_pathway: { color: '#0d9488', label: '参与通路' },
  has_phenotype: { color: '#c026d3', label: '具有表型' },
  located_in_gene: { color: '#2563eb', label: '定位于基因' },
  variant_pathogenicity_for_disease: { color: '#dc2626', label: '变异致病性' }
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
  const detail = text(classification.value || confidence.tier, 100)
  const label = GNT_EDGE_META[edge.type]?.label || edge.type

  return detail ? `${label} · ${detail}` : label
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
