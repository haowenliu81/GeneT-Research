'use client'

import { useId, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Dialog, DialogContent, DialogTitle, preventCloseButtonAutoFocus } from '@/components/ui/dialog'
import {
  GNT_EDGE_META,
  GNT_GRAPH_COLUMNS,
  GNT_NODE_COLORS,
  type GntGraphEdge,
  gntGraphEdgeKey,
  gntGraphEdgeLabel,
  type GntGraphNode,
  gntGraphPathEdges,
  gntGraphScalarProperties,
  graphColumnForType,
  longestGntGraphChain,
  type NormalizedGntGraph
} from '@/lib/gnt-graph'
import { cn } from '@/lib/utils'

const NODE_WIDTH = 172
const NODE_HEIGHT = 56
const COLUMN_GAP = 108
const ROW_GAP = 22
const PADDING_X = 32
const HEADER_HEIGHT = 50
const MIN_GRAPH_HEIGHT = 270

type PositionedNode = GntGraphNode & {
  x: number
  y: number
}

type GraphLayout = {
  columnLabels: Array<{ label: string; x: number }>
  height: number
  nodes: PositionedNode[]
  nodesById: Record<string, PositionedNode>
  width: number
}

function shortLabel(value: string, limit = 23): string {
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value
}

function nodeTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    ClinicalInfo: 'Clinical info',
    Disease: 'Disease',
    Gene: 'Gene',
    Pathway: 'Pathway',
    Patient: 'Patient',
    Phenotype: 'Phenotype',
    Protein: 'Protein',
    Publication: 'Publication',
    Sample: 'Sample',
    Variant: 'Variant'
  }

  return labels[type] || type
}

function makeLayout(graph: NormalizedGntGraph): GraphLayout {
  const occupiedColumns = [...new Set(graph.nodes.map(node => graphColumnForType(node.type)))].sort((a, b) => a - b)
  const displayColumnBySource = new Map(occupiedColumns.map((source, index) => [source, index]))
  const grouped = new Map<number, GntGraphNode[]>()

  for (const node of graph.nodes) {
    const sourceColumn = graphColumnForType(node.type)
    const displayColumn = displayColumnBySource.get(sourceColumn) ?? 0
    const group = grouped.get(displayColumn) || []

    group.push(node)
    grouped.set(displayColumn, group)
  }

  for (const group of grouped.values()) {
    group.sort((left, right) => left.label.localeCompare(right.label, 'zh-CN'))
  }

  const maxRows = Math.max(1, ...[...grouped.values()].map(group => group.length))
  const height = Math.max(MIN_GRAPH_HEIGHT, HEADER_HEIGHT + maxRows * (NODE_HEIGHT + ROW_GAP) + 20)

  const width = Math.max(
    720,
    PADDING_X * 2 +
      Math.max(1, occupiedColumns.length) * NODE_WIDTH +
      Math.max(0, occupiedColumns.length - 1) * COLUMN_GAP
  )

  const nodes: PositionedNode[] = []

  for (const [displayColumn, group] of grouped) {
    const groupHeight = group.length * NODE_HEIGHT + Math.max(0, group.length - 1) * ROW_GAP
    const availableHeight = height - HEADER_HEIGHT - 20
    const startY = HEADER_HEIGHT + Math.max(0, (availableHeight - groupHeight) / 2)

    group.forEach((node, row) => {
      nodes.push({
        ...node,
        x: PADDING_X + displayColumn * (NODE_WIDTH + COLUMN_GAP),
        y: startY + row * (NODE_HEIGHT + ROW_GAP)
      })
    })
  }

  const columnLabels = occupiedColumns.map((sourceColumn, displayColumn) => ({
    label: GNT_GRAPH_COLUMNS[sourceColumn]?.title || '其他证据',
    x: PADDING_X + displayColumn * (NODE_WIDTH + COLUMN_GAP) + NODE_WIDTH / 2
  }))

  return {
    columnLabels,
    height,
    nodes,
    nodesById: Object.fromEntries(nodes.map(node => [node.id, node])),
    width
  }
}

function edgePath(source: PositionedNode, target: PositionedNode): string {
  const sourceOnLeft = source.x <= target.x
  const x1 = sourceOnLeft ? source.x + NODE_WIDTH : source.x
  const x2 = sourceOnLeft ? target.x : target.x + NODE_WIDTH
  const y1 = source.y + NODE_HEIGHT / 2
  const y2 = target.y + NODE_HEIGHT / 2

  if (Math.abs(x2 - x1) < 8) {
    const bend = source.x + NODE_WIDTH + 36

    return `M ${x1} ${y1} C ${bend} ${y1}, ${bend} ${y2}, ${x2} ${y2}`
  }

  const bend = Math.max(44, Math.abs(x2 - x1) * 0.42)
  const control1 = sourceOnLeft ? x1 + bend : x1 - bend
  const control2 = sourceOnLeft ? x2 - bend : x2 + bend

  return `M ${x1} ${y1} C ${control1} ${y1}, ${control2} ${y2}, ${x2} ${y2}`
}

function GraphLegend({ edges }: { edges: GntGraphEdge[] }) {
  const types = [...new Set(edges.map(edge => edge.type))]

  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1.5" data-slot="gnt-graph-legend">
      {types.map(type => (
        <span className="inline-flex items-center gap-1.5 text-[0.58rem] text-(--ui-text-tertiary)" key={type}>
          <span
            aria-hidden
            className="h-0.5 w-4 rounded-full"
            style={{ backgroundColor: GNT_EDGE_META[type]?.color || '#94a3b8' }}
          />
          {GNT_EDGE_META[type]?.label || type}
        </span>
      ))}
    </div>
  )
}

function GraphDetails({
  graph,
  pathIds,
  selectedEdge,
  selectedNode
}: {
  graph: NormalizedGntGraph
  pathIds: string[]
  selectedEdge: GntGraphEdge | null
  selectedNode: GntGraphNode | null
}) {
  const pathEdges = gntGraphPathEdges(graph, pathIds)
  const item = selectedEdge || selectedNode
  const properties = gntGraphScalarProperties(item?.properties)

  if (!item && pathIds.length < 2) {
    return null
  }

  return (
    <div className="grid gap-2 border-t border-(--ui-stroke-tertiary) bg-(--ui-bg-secondary)/35 px-3 py-2.5">
      {pathIds.length >= 2 && (
        <div data-slot="gnt-graph-path">
          <div className="mb-1 text-[0.58rem] font-medium uppercase tracking-[0.08em] text-(--ui-text-tertiary)">
            推理路径
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[0.64rem] text-foreground/85">
            {pathIds.map((id, index) => (
              <span className="contents" key={id}>
                {index > 0 && (
                  <span className="text-[0.54rem] text-(--ui-text-tertiary)">
                    {GNT_EDGE_META[pathEdges[index - 1]?.type]?.label || '关联'} →
                  </span>
                )}
                <span className="rounded-md bg-background/75 px-1.5 py-0.5 ring-1 ring-inset ring-(--ui-stroke-tertiary)">
                  {graph.nodesById[id]?.label || id}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {item && (
        <div data-slot="gnt-graph-detail">
          <div className="flex items-center gap-2">
            <span className="text-[0.67rem] font-semibold text-foreground">
              {selectedEdge
                ? gntGraphEdgeLabel(selectedEdge)
                : `${nodeTypeLabel(selectedNode?.type || '')} · ${selectedNode?.label}`}
            </span>
            {selectedEdge && (
              <span className="truncate font-mono text-[0.55rem] text-(--ui-text-tertiary)">
                {graph.nodesById[selectedEdge.src]?.label} → {graph.nodesById[selectedEdge.dst]?.label}
              </span>
            )}
          </div>
          {properties.length > 0 ? (
            <div className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              {properties.map(([key, value]) => (
                <div className="flex min-w-0 gap-1.5 text-[0.58rem]" key={key}>
                  <span className="shrink-0 text-(--ui-text-tertiary)">{key}</span>
                  <span className="truncate text-foreground/75" title={value}>
                    {value}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-[0.58rem] text-(--ui-text-tertiary)">该项没有额外的结构化属性。</p>
          )}
        </div>
      )}
    </div>
  )
}

function GraphViewport({
  activeEdgeKeys,
  activeNodeIds,
  graph,
  layout,
  markerPrefix,
  onBackgroundClick,
  onEdgeClick,
  onNodeClick,
  onNodeDoubleClick,
  selectedEdge,
  selectedNode
}: {
  activeEdgeKeys: Set<string> | null
  activeNodeIds: Set<string> | null
  graph: NormalizedGntGraph
  layout: GraphLayout
  markerPrefix: string
  onBackgroundClick: () => void
  onEdgeClick: (edge: GntGraphEdge) => void
  onNodeClick: (node: GntGraphNode) => void
  onNodeDoubleClick: (node: GntGraphNode) => void
  selectedEdge: GntGraphEdge | null
  selectedNode: GntGraphNode | null
}) {
  const edgeTypes = [...new Set(graph.edges.map(edge => edge.type))]

  return (
    <div
      className="max-h-[28rem] min-h-64 overflow-auto bg-[radial-gradient(circle_at_top,color-mix(in_srgb,var(--dt-accent)_5%,transparent),transparent_45%)]"
      data-slot="gnt-graph-viewport"
    >
      <svg
        aria-label={`动态知识图，${graph.nodes.length} 个节点，${graph.edges.length} 条关系`}
        className="block min-h-full"
        height={layout.height}
        onClick={onBackgroundClick}
        role="img"
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        width={layout.width}
      >
        <defs>
          {edgeTypes.map(type => {
            const markerId = `${markerPrefix}-${type.replace(/[^a-z0-9_-]/gi, '-')}`

            return (
              <marker
                id={markerId}
                key={type}
                markerHeight="7"
                markerUnits="strokeWidth"
                markerWidth="7"
                orient="auto"
                refX="6"
                refY="3.5"
                viewBox="0 0 7 7"
              >
                <path d="M 0 0 L 7 3.5 L 0 7 z" fill={GNT_EDGE_META[type]?.color || '#94a3b8'} />
              </marker>
            )
          })}
        </defs>

        {layout.columnLabels.map(column => (
          <text
            className="fill-(--ui-text-tertiary) text-[11px] font-medium"
            key={column.label}
            textAnchor="middle"
            x={column.x}
            y={24}
          >
            {column.label}
          </text>
        ))}

        {graph.edges.map(edge => {
          const source = layout.nodesById[edge.src]
          const target = layout.nodesById[edge.dst]

          if (!source || !target) {
            return null
          }

          const key = gntGraphEdgeKey(edge)
          const active = !activeEdgeKeys || activeEdgeKeys.has(key)
          const selected = selectedEdge != null && gntGraphEdgeKey(selectedEdge) === key
          const color = GNT_EDGE_META[edge.type]?.color || '#94a3b8'
          const d = edgePath(source, target)
          const markerId = `${markerPrefix}-${edge.type.replace(/[^a-z0-9_-]/gi, '-')}`

          return (
            <g
              className={cn('cursor-pointer transition-opacity', active ? 'opacity-90' : 'opacity-[0.12]')}
              data-edge-key={key}
              key={key}
              onClick={event => {
                event.stopPropagation()
                onEdgeClick(edge)
              }}
            >
              <title>{gntGraphEdgeLabel(edge)}</title>
              <path d={d} fill="none" stroke="transparent" strokeWidth="14" />
              <path
                d={d}
                fill="none"
                markerEnd={`url(#${markerId})`}
                stroke={color}
                strokeLinecap="round"
                strokeWidth={selected ? 3.2 : active ? 2.2 : 1.4}
              />
            </g>
          )
        })}

        {layout.nodes.map(node => {
          const colors = GNT_NODE_COLORS[node.type] || { fill: '#f1f5f9', stroke: '#64748b' }
          const active = !activeNodeIds || activeNodeIds.has(node.id)
          const selected = selectedNode?.id === node.id

          return (
            <g
              className={cn('cursor-pointer transition-opacity', active ? 'opacity-100' : 'opacity-[0.18]')}
              data-node-id={node.id}
              key={node.id}
              onClick={event => {
                event.stopPropagation()
                onNodeClick(node)
              }}
              onDoubleClick={event => {
                event.stopPropagation()
                onNodeDoubleClick(node)
              }}
              role="button"
              tabIndex={0}
            >
              <title>{`${nodeTypeLabel(node.type)}: ${node.label}`}</title>
              <rect
                fill={colors.fill}
                height={NODE_HEIGHT}
                rx="12"
                stroke={colors.stroke}
                strokeWidth={selected ? 3 : 1.7}
                width={NODE_WIDTH}
                x={node.x}
                y={node.y}
              />
              <text fill={colors.stroke} fontSize="10" fontWeight="600" x={node.x + 13} y={node.y + 19}>
                {nodeTypeLabel(node.type)}
              </text>
              <text fill="#172033" fontSize="12.5" fontWeight="500" x={node.x + 13} y={node.y + 39}>
                {shortLabel(node.label)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function GntKnowledgeGraph({ graph }: { graph: NormalizedGntGraph }) {
  const markerPrefix = useId().replace(/[^a-z0-9_-]/gi, '')
  const layout = useMemo(() => makeLayout(graph), [graph])
  const [focusId, setFocusId] = useState<string | null>(null)
  const [pathIds, setPathIds] = useState<string[]>([])
  const [selectedNode, setSelectedNode] = useState<GntGraphNode | null>(null)
  const [selectedEdge, setSelectedEdge] = useState<GntGraphEdge | null>(null)
  const [fullscreen, setFullscreen] = useState(false)

  const pathEdgeKeys = useMemo(() => new Set(gntGraphPathEdges(graph, pathIds).map(gntGraphEdgeKey)), [graph, pathIds])

  const neighborhood = useMemo(() => {
    if (!focusId) {
      return null
    }

    const ids = new Set([focusId])

    for (const edge of graph.edges) {
      if (edge.src === focusId) {
        ids.add(edge.dst)
      }

      if (edge.dst === focusId) {
        ids.add(edge.src)
      }
    }

    return ids
  }, [focusId, graph.edges])

  const activeNodeIds = pathIds.length > 1 ? new Set(pathIds) : neighborhood

  const activeEdgeKeys =
    pathIds.length > 1
      ? pathEdgeKeys
      : focusId
        ? new Set(
            graph.edges.filter(edge => edge.src === focusId || edge.dst === focusId).map(edge => gntGraphEdgeKey(edge))
          )
        : null

  const reset = () => {
    setFocusId(null)
    setPathIds([])
    setSelectedNode(null)
    setSelectedEdge(null)
  }

  const selectNode = (node: GntGraphNode) => {
    setFocusId(node.id)
    setPathIds([])
    setSelectedNode(node)
    setSelectedEdge(null)
  }

  const showPath = (node?: GntGraphNode | null) => {
    const start =
      node ||
      selectedNode ||
      graph.nodes.find(candidate => ['ClinicalInfo', 'Patient', 'Sample'].includes(candidate.type)) ||
      graph.nodes[0]

    if (!start) {
      return
    }

    setFocusId(null)
    setSelectedNode(start)
    setSelectedEdge(null)
    setPathIds(longestGntGraphChain(graph, start.id))
  }

  const viewportProps = {
    activeEdgeKeys,
    activeNodeIds,
    graph,
    layout,
    markerPrefix,
    onBackgroundClick: reset,
    onEdgeClick: (edge: GntGraphEdge) => {
      setFocusId(null)
      setPathIds([])
      setSelectedEdge(edge)
      setSelectedNode(null)
    },
    onNodeClick: selectNode,
    onNodeDoubleClick: (node: GntGraphNode) => showPath(node),
    selectedEdge,
    selectedNode
  }

  return (
    <>
      <section
        className="overflow-hidden rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated)"
        data-slot="gnt-knowledge-graph"
      >
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-(--ui-stroke-tertiary) px-3 py-2.5">
          <div>
            <h4 className="text-[0.68rem] font-semibold text-foreground">动态知识图</h4>
            <p className="mt-0.5 text-[0.57rem] text-(--ui-text-tertiary)">
              单击查看邻域，双击节点展开推理路径；数据来自 Pipeline 完整结果。
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              className="h-6 rounded-md px-2 text-[0.58rem]"
              onClick={() => showPath()}
              type="button"
              variant="ghost"
            >
              <Codicon name="type-hierarchy" size="0.65rem" />
              展开推理路径
            </Button>
            <Button
              aria-label="重置知识图"
              className="size-6 rounded-md"
              onClick={reset}
              size="icon-xs"
              type="button"
              variant="ghost"
            >
              <Codicon name="discard" size="0.65rem" />
            </Button>
            <Button
              className="h-6 rounded-md px-2 text-[0.58rem]"
              onClick={() => setFullscreen(true)}
              type="button"
              variant="outline"
            >
              <Codicon name="screen-full" size="0.65rem" />
              全屏
            </Button>
          </div>
        </div>

        <div className="border-b border-(--ui-stroke-tertiary) px-3 py-2">
          <GraphLegend edges={graph.edges} />
        </div>
        <GraphViewport {...viewportProps} />
        <GraphDetails graph={graph} pathIds={pathIds} selectedEdge={selectedEdge} selectedNode={selectedNode} />
        {(graph.omittedNodes > 0 || graph.omittedEdges > 0) && (
          <p className="border-t border-(--ui-stroke-tertiary) px-3 py-1.5 text-[0.54rem] text-(--ui-text-tertiary)">
            为保证交互性能，本视图省略了 {graph.omittedNodes} 个节点和 {graph.omittedEdges} 条关系。
          </p>
        )}
      </section>

      <Dialog onOpenChange={setFullscreen} open={fullscreen}>
        <DialogContent
          className="grid h-[min(92vh,940px)] w-[min(96vw,1500px)] max-w-none grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0"
          onOpenAutoFocus={preventCloseButtonAutoFocus}
        >
          <DialogTitle className="px-4 pb-2 pt-3.5">GNT 动态知识图</DialogTitle>
          <div className="border-y border-(--ui-stroke-tertiary) px-4 py-2">
            <GraphLegend edges={graph.edges} />
          </div>
          <div className="min-h-0 overflow-auto">
            <GraphViewport {...viewportProps} />
          </div>
          <GraphDetails graph={graph} pathIds={pathIds} selectedEdge={selectedEdge} selectedNode={selectedNode} />
        </DialogContent>
      </Dialog>
    </>
  )
}
