'use client'

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Dialog, DialogContent, DialogTitle, preventCloseButtonAutoFocus } from '@/components/ui/dialog'
import { useZoomPan } from '@/components/ui/use-zoom-pan'
import {
  GNT_EDGE_META,
  GNT_GRAPH_COLUMNS,
  type GntGraphEdge,
  gntGraphEdgeCaption,
  gntGraphEdgeKey,
  gntGraphEdgeLabel,
  type GntGraphNode,
  gntGraphNodeBadge,
  gntGraphNodeColors,
  gntGraphNodeKindLabel,
  gntGraphNodeSubtitle,
  gntGraphNodeTitle,
  gntGraphPathEdges,
  gntGraphScalarProperties,
  graphColumnForType,
  longestGntGraphChain,
  type NormalizedGntGraph
} from '@/lib/gnt-graph'
import { RefreshCw, ZoomIn, ZoomOut } from '@/lib/icons'
import { cn } from '@/lib/utils'

const NODE_WIDTH = 200
const NODE_HEIGHT = 82
const COLUMN_GAP = 128
const ROW_GAP = 38
const PADDING_X = 36
const HEADER_HEIGHT = 50
const MIN_GRAPH_HEIGHT = 300
const DEFAULT_INLINE_VIEWPORT_HEIGHT = 320
const MIN_INLINE_VIEWPORT_HEIGHT = 180
const MAX_INLINE_VIEWPORT_HEIGHT = 900
const DEFAULT_WINDOW_WIDTH = 1180
const DEFAULT_WINDOW_HEIGHT = 760
const MIN_WINDOW_WIDTH = 560
const MIN_WINDOW_HEIGHT = 420

const BADGE_TONES: Record<string, { fill: string; text: string }> = {
  high: { fill: '#ffedd5', text: '#c2410c' },
  info: { fill: '#e2e8f0', text: '#475569' },
  low: { fill: '#f1f5f9', text: '#64748b' },
  moderate: { fill: '#fef9c3', text: '#a16207' }
}

type WindowRect = { height: number; width: number; x: number; y: number }

type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const RESIZE_HANDLES: Array<{ cursor: string; edge: ResizeEdge; className: string }> = [
  { className: 'inset-x-3 top-0 h-1.5', cursor: 'ns-resize', edge: 'n' },
  { className: 'inset-x-3 bottom-0 h-1.5', cursor: 'ns-resize', edge: 's' },
  { className: 'inset-y-3 left-0 w-1.5', cursor: 'ew-resize', edge: 'w' },
  { className: 'inset-y-3 right-0 w-1.5', cursor: 'ew-resize', edge: 'e' },
  { className: 'left-0 top-0 size-3', cursor: 'nwse-resize', edge: 'nw' },
  { className: 'right-0 top-0 size-3', cursor: 'nesw-resize', edge: 'ne' },
  { className: 'bottom-0 left-0 size-3', cursor: 'nesw-resize', edge: 'sw' },
  { className: 'bottom-0 right-0 size-3', cursor: 'nwse-resize', edge: 'se' }
]

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function defaultWindowRect(): WindowRect {
  if (typeof window === 'undefined') {
    return { height: DEFAULT_WINDOW_HEIGHT, width: DEFAULT_WINDOW_WIDTH, x: 40, y: 40 }
  }

  const width = clamp(Math.round(window.innerWidth * 0.9), MIN_WINDOW_WIDTH, window.innerWidth - 24)
  const height = clamp(Math.round(window.innerHeight * 0.86), MIN_WINDOW_HEIGHT, window.innerHeight - 24)

  return {
    height,
    width,
    x: Math.max(12, Math.round((window.innerWidth - width) / 2)),
    y: Math.max(12, Math.round((window.innerHeight - height) / 2))
  }
}

function applyResizeDelta(rect: WindowRect, edge: ResizeEdge, dx: number, dy: number): WindowRect {
  let { x, y, width, height } = rect
  const maxWidth = typeof window === 'undefined' ? DEFAULT_WINDOW_WIDTH : window.innerWidth - 16
  const maxHeight = typeof window === 'undefined' ? DEFAULT_WINDOW_HEIGHT : window.innerHeight - 16

  if (edge.includes('e')) {
    width = clamp(Math.round(width + dx), MIN_WINDOW_WIDTH, maxWidth - x)
  }

  if (edge.includes('s')) {
    height = clamp(Math.round(height + dy), MIN_WINDOW_HEIGHT, maxHeight - y)
  }

  if (edge.includes('w')) {
    const nextWidth = clamp(Math.round(width - dx), MIN_WINDOW_WIDTH, width + x - 8)
    x += width - nextWidth
    width = nextWidth
  }

  if (edge.includes('n')) {
    const nextHeight = clamp(Math.round(height - dy), MIN_WINDOW_HEIGHT, height + y - 8)
    y += height - nextHeight
    height = nextHeight
  }

  return {
    height,
    width,
    x: clamp(x, 8, Math.max(8, (typeof window === 'undefined' ? DEFAULT_WINDOW_WIDTH : window.innerWidth) - width - 8)),
    y: clamp(
      y,
      8,
      Math.max(8, (typeof window === 'undefined' ? DEFAULT_WINDOW_HEIGHT : window.innerHeight) - height - 8)
    )
  }
}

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

function shortLabel(value: string, limit = 26): string {
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value
}

function nodeTypeLabel(type: string): string {
  return gntGraphNodeKindLabel(type)
}

function cubicPoint(t: number, p0: number, p1: number, p2: number, p3: number): number {
  const mt = 1 - t

  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3
}

function edgeGeometry(source: PositionedNode, target: PositionedNode) {
  const sourceOnLeft = source.x <= target.x
  const x1 = sourceOnLeft ? source.x + NODE_WIDTH : source.x
  const x2 = sourceOnLeft ? target.x : target.x + NODE_WIDTH
  const y1 = source.y + NODE_HEIGHT / 2
  const y2 = target.y + NODE_HEIGHT / 2

  if (Math.abs(x2 - x1) < 8) {
    const bend = source.x + NODE_WIDTH + 40

    return {
      c1x: bend,
      c1y: y1,
      c2x: bend,
      c2y: y2,
      d: `M ${x1} ${y1} C ${bend} ${y1}, ${bend} ${y2}, ${x2} ${y2}`,
      midX: bend,
      midY: (y1 + y2) / 2,
      x1,
      x2,
      y1,
      y2
    }
  }

  const bend = Math.max(52, Math.abs(x2 - x1) * 0.45)
  const c1x = sourceOnLeft ? x1 + bend : x1 - bend
  const c2x = sourceOnLeft ? x2 - bend : x2 + bend

  return {
    c1x,
    c1y: y1,
    c2x,
    c2y: y2,
    d: `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`,
    midX: cubicPoint(0.5, x1, c1x, c2x, x2),
    midY: cubicPoint(0.5, y1, y1, y2, y2),
    x1,
    x2,
    y1,
    y2
  }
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
                  {gntGraphNodeTitle(graph.nodesById[id] || { id, label: id, properties: {}, type: 'Other' })}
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
                : `${nodeTypeLabel(selectedNode?.type || '')} · ${selectedNode ? gntGraphNodeTitle(selectedNode) : ''}`}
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

function GraphSvg({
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
  void markerPrefix

  return (
    <svg
      aria-label={`动态知识图，${graph.nodes.length} 个节点，${graph.edges.length} 条关系`}
      className="block"
      height={layout.height}
      onClick={onBackgroundClick}
      role="img"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      width={layout.width}
    >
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
        const geometry = edgeGeometry(source, target)
        const caption = gntGraphEdgeCaption(edge)

        return (
          <g
            className={cn('cursor-pointer transition-opacity', active ? 'opacity-95' : 'opacity-[0.14]')}
            data-edge-key={key}
            key={key}
            onClick={event => {
              event.stopPropagation()
              onEdgeClick(edge)
            }}
            onPointerDown={event => event.stopPropagation()}
          >
            <title>{gntGraphEdgeLabel(edge)}</title>
            <path d={geometry.d} fill="none" stroke="transparent" strokeWidth="16" />
            <path
              d={geometry.d}
              fill="none"
              stroke={color}
              strokeLinecap="round"
              strokeOpacity={selected ? 0.95 : 0.72}
              strokeWidth={selected ? 2.8 : active ? 2 : 1.5}
            />
            <rect
              fill="var(--ui-bg-elevated, #ffffff)"
              height="16"
              rx="4"
              width={Math.max(36, caption.length * 7 + 14)}
              x={geometry.midX - Math.max(18, (caption.length * 7 + 14) / 2)}
              y={geometry.midY - 9}
            />
            <text
              data-edge-caption={key}
              fill="#64748b"
              fontSize="10"
              textAnchor="middle"
              x={geometry.midX}
              y={geometry.midY + 3.5}
            >
              {caption}
            </text>
          </g>
        )
      })}

      {layout.nodes.map(node => {
        const colors = gntGraphNodeColors(node.type)
        const active = !activeNodeIds || activeNodeIds.has(node.id)
        const selected = selectedNode?.id === node.id
        const title = shortLabel(gntGraphNodeTitle(node), 24)
        const subtitle = shortLabel(gntGraphNodeSubtitle(node), 28)
        const badge = gntGraphNodeBadge(node)
        const badgeTone = badge ? BADGE_TONES[badge.tone] : null
        const kind = gntGraphNodeKindLabel(node.type)

        return (
          <g
            className={cn('cursor-pointer transition-opacity', active ? 'opacity-100' : 'opacity-[0.18]')}
            data-node-id={node.id}
            data-node-kind={kind}
            key={node.id}
            onClick={event => {
              event.stopPropagation()
              onNodeClick(node)
            }}
            onDoubleClick={event => {
              event.stopPropagation()
              onNodeDoubleClick(node)
            }}
            onPointerDown={event => event.stopPropagation()}
            role="button"
            tabIndex={0}
          >
            <title>{`${kind}: ${gntGraphNodeTitle(node)}`}</title>
            <rect
              fill={colors.fill}
              height={NODE_HEIGHT}
              rx="12"
              stroke={selected ? colors.accent : '#e2e8f0'}
              strokeWidth={selected ? 2.2 : 1}
              width={NODE_WIDTH}
              x={node.x}
              y={node.y}
            />
            <rect fill={colors.accent} height={NODE_HEIGHT - 2} rx="1.5" width="4" x={node.x + 1} y={node.y + 1} />
            <text
              fill={colors.accent}
              fontSize="9"
              fontWeight="700"
              letterSpacing="0.08em"
              x={node.x + 16}
              y={node.y + 20}
            >
              {kind}
            </text>
            {badge && badgeTone ? (
              <g>
                <rect
                  fill={badgeTone.fill}
                  height="16"
                  rx="8"
                  width={Math.max(34, badge.label.length * 7 + 14)}
                  x={node.x + NODE_WIDTH - Math.max(34, badge.label.length * 7 + 14) - 10}
                  y={node.y + 10}
                />
                <text
                  data-node-badge={node.id}
                  fill={badgeTone.text}
                  fontSize="9"
                  fontWeight="700"
                  textAnchor="middle"
                  x={node.x + NODE_WIDTH - Math.max(34, badge.label.length * 7 + 14) / 2 - 10}
                  y={node.y + 21.5}
                >
                  {badge.label}
                </text>
              </g>
            ) : null}
            <text fill="#0f172a" fontSize="13" fontWeight="700" x={node.x + 16} y={node.y + 44}>
              {title}
            </text>
            {subtitle ? (
              <text data-node-subtitle={node.id} fill="#64748b" fontSize="10.5" x={node.x + 16} y={node.y + 64}>
                {subtitle}
              </text>
            ) : null}
          </g>
        )
      })}
    </svg>
  )
}

function ContentZoomToolbar({
  onReset,
  onZoomIn,
  onZoomOut,
  scale
}: {
  onReset: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  scale: number
}) {
  return (
    <div
      className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-(--ui-stroke-secondary) bg-background/90 p-1 shadow-sm backdrop-blur"
      data-slot="gnt-graph-content-zoom"
      onPointerDown={event => event.stopPropagation()}
    >
      <Button
        aria-label="缩小图谱内容"
        className="size-7 rounded-full"
        onClick={onZoomOut}
        size="icon-xs"
        type="button"
        variant="ghost"
      >
        <ZoomOut className="size-3.5" />
      </Button>
      <button
        aria-label="适配全貌"
        className="min-w-11 rounded-full px-1.5 text-center font-mono text-[0.62rem] text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground"
        onClick={onReset}
        title="适配全貌"
        type="button"
      >
        {Math.round(scale * 100)}%
      </button>
      <Button
        aria-label="放大图谱内容"
        className="size-7 rounded-full"
        onClick={onZoomIn}
        size="icon-xs"
        type="button"
        variant="ghost"
      >
        <ZoomIn className="size-3.5" />
      </Button>
      <Button
        aria-label="适配图谱全貌"
        className="size-7 rounded-full"
        onClick={onReset}
        size="icon-xs"
        type="button"
        variant="ghost"
      >
        <RefreshCw className="size-3.5" />
      </Button>
    </div>
  )
}

function GraphViewport({
  activeEdgeKeys,
  activeNodeIds,
  className,
  fill,
  graph,
  layout,
  markerPrefix,
  onBackgroundClick,
  onEdgeClick,
  onNodeClick,
  onNodeDoubleClick,
  selectedEdge,
  selectedNode,
  style
}: {
  activeEdgeKeys: Set<string> | null
  activeNodeIds: Set<string> | null
  className?: string
  fill?: boolean
  graph: NormalizedGntGraph
  layout: GraphLayout
  markerPrefix: string
  onBackgroundClick: () => void
  onEdgeClick: (edge: GntGraphEdge) => void
  onNodeClick: (node: GntGraphNode) => void
  onNodeDoubleClick: (node: GntGraphNode) => void
  selectedEdge: GntGraphEdge | null
  selectedNode: GntGraphNode | null
  style?: CSSProperties
}) {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const fittedKeyRef = useRef<string | null>(null)
  const { fitToView, panning, scale, stageProps, style: transformStyle, zoomIn, zoomOut } = useZoomPan()

  const layoutKey = `${layout.width}x${layout.height}:${graph.nodes.length}:${graph.edges.length}`

  const applyFit = useCallback(() => {
    const el = surfaceRef.current

    if (!el) {
      return false
    }

    const rect = el.getBoundingClientRect()

    if (rect.width < 8 || rect.height < 8) {
      return false
    }

    fitToView(layout.width, layout.height, Math.max(8, rect.width - 24), Math.max(8, rect.height - 24))
    fittedKeyRef.current = layoutKey

    return true
  }, [fitToView, layout.height, layout.width, layoutKey])

  useEffect(() => {
    fittedKeyRef.current = null
  }, [layoutKey])

  useEffect(() => {
    const el = surfaceRef.current

    if (!el) {
      return
    }

    const tryFit = () => {
      if (fittedKeyRef.current === layoutKey) {
        return
      }

      applyFit()
    }

    tryFit()

    if (typeof ResizeObserver === 'undefined') {
      return
    }

    const observer = new ResizeObserver(() => tryFit())
    observer.observe(el)

    return () => observer.disconnect()
  }, [applyFit, layoutKey])

  const svg = (
    <GraphSvg
      activeEdgeKeys={activeEdgeKeys}
      activeNodeIds={activeNodeIds}
      graph={graph}
      layout={layout}
      markerPrefix={markerPrefix}
      onBackgroundClick={onBackgroundClick}
      onEdgeClick={onEdgeClick}
      onNodeClick={onNodeClick}
      onNodeDoubleClick={onNodeDoubleClick}
      selectedEdge={selectedEdge}
      selectedNode={selectedNode}
    />
  )

  return (
    <div
      className={cn(
        'relative overflow-hidden bg-[radial-gradient(circle_at_top,color-mix(in_srgb,var(--dt-accent)_5%,transparent),transparent_45%)]',
        fill ? 'h-full min-h-0' : 'min-h-64',
        className
      )}
      data-slot="gnt-graph-viewport"
      data-zoom={scale.toFixed(2)}
      ref={surfaceRef}
      style={style}
    >
      <div
        className={cn(
          'absolute inset-0 touch-none select-none overflow-hidden',
          panning ? 'cursor-grabbing' : 'cursor-grab'
        )}
        {...stageProps}
      >
        <div className="flex min-h-full min-w-full items-center justify-center p-3">
          <div className="origin-center will-change-transform" style={transformStyle}>
            {svg}
          </div>
        </div>
      </div>
      <ContentZoomToolbar onReset={() => void applyFit()} onZoomIn={zoomIn} onZoomOut={zoomOut} scale={scale} />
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
  const [viewportHeight, setViewportHeight] = useState(DEFAULT_INLINE_VIEWPORT_HEIGHT)
  const [windowRect, setWindowRect] = useState<WindowRect>(defaultWindowRect)
  const [resizingEdge, setResizingEdge] = useState<ResizeEdge | null>(null)

  useEffect(() => {
    if (!fullscreen) {
      return
    }

    setWindowRect(defaultWindowRect())
  }, [fullscreen])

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

  const startInlineResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault()
      const startY = event.clientY
      const startHeight = viewportHeight

      const onMove = (move: PointerEvent) => {
        setViewportHeight(
          clamp(
            Math.round(startHeight + (move.clientY - startY)),
            MIN_INLINE_VIEWPORT_HEIGHT,
            Math.min(MAX_INLINE_VIEWPORT_HEIGHT, Math.round(window.innerHeight * 0.75))
          )
        )
      }

      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp, { once: true })
    },
    [viewportHeight]
  )

  const startWindowResize = useCallback(
    (edge: ResizeEdge, event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault()
      event.stopPropagation()
      const startX = event.clientX
      const startY = event.clientY
      const startRect = windowRect
      setResizingEdge(edge)

      const onMove = (move: PointerEvent) => {
        setWindowRect(applyResizeDelta(startRect, edge, move.clientX - startX, move.clientY - startY))
      }

      const onUp = () => {
        setResizingEdge(null)
        window.removeEventListener('pointermove', onMove)
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp, { once: true })
    },
    [windowRect]
  )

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
              首次展示自适应全貌；滚轮缩放、拖拽空白处平移；也可打开更大的缩放窗口。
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
              缩放窗口
            </Button>
          </div>
        </div>

        <div className="border-b border-(--ui-stroke-tertiary) px-3 py-2">
          <GraphLegend edges={graph.edges} />
        </div>
        <GraphViewport {...viewportProps} style={{ height: viewportHeight }} />
        <div
          aria-label="调整知识图高度"
          className="group/sash relative h-2 cursor-row-resize border-t border-(--ui-stroke-tertiary) bg-(--ui-bg-secondary)/25"
          data-slot="gnt-graph-height-sash"
          onDoubleClick={() => setViewportHeight(DEFAULT_INLINE_VIEWPORT_HEIGHT)}
          onPointerDown={startInlineResize}
          role="separator"
          title="拖拽调整高度"
        >
          <div className="absolute inset-x-1/3 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-(--ui-stroke-secondary)/70 transition-colors group-hover/sash:bg-(--ui-stroke-secondary)" />
        </div>
        <GraphDetails graph={graph} pathIds={pathIds} selectedEdge={selectedEdge} selectedNode={selectedNode} />
        {(graph.omittedNodes > 0 || graph.omittedEdges > 0) && (
          <p className="border-t border-(--ui-stroke-tertiary) px-3 py-1.5 text-[0.54rem] text-(--ui-text-tertiary)">
            为保证交互性能，本视图省略了 {graph.omittedNodes} 个节点和 {graph.omittedEdges} 条关系。
          </p>
        )}
      </section>

      <Dialog onOpenChange={setFullscreen} open={fullscreen}>
        <DialogContent
          className={cn(
            'left-0 top-0 max-h-none max-w-none translate-x-0 translate-y-0 grid grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0',
            resizingEdge && 'select-none duration-0 data-[state=open]:zoom-in-100'
          )}
          onOpenAutoFocus={preventCloseButtonAutoFocus}
          style={{
            height: windowRect.height,
            left: windowRect.x,
            top: windowRect.y,
            width: windowRect.width
          }}
        >
          <DialogTitle className="px-4 pb-2 pr-12 pt-3.5">
            GNT 动态知识图
            <span className="ml-2 text-[0.58rem] font-normal text-(--ui-text-tertiary)">
              滚轮缩放内容 · 拖拽空白处平移 · 边角调整窗口大小
            </span>
          </DialogTitle>
          <div className="border-y border-(--ui-stroke-tertiary) px-4 py-2">
            <GraphLegend edges={graph.edges} />
          </div>
          <div className="min-h-0 overflow-hidden">
            <GraphViewport {...viewportProps} fill />
          </div>
          <GraphDetails graph={graph} pathIds={pathIds} selectedEdge={selectedEdge} selectedNode={selectedNode} />
          {RESIZE_HANDLES.map(handle => (
            <div
              aria-hidden
              className={cn('absolute z-30 touch-none', handle.className)}
              data-resize-edge={handle.edge}
              data-slot="gnt-graph-window-resize"
              key={handle.edge}
              onPointerDown={event => startWindowResize(handle.edge, event)}
              style={{ cursor: handle.cursor }}
            />
          ))}
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-1.5 right-1.5 size-3 rounded-sm border-b-2 border-r-2 border-(--ui-stroke-secondary)/80"
            data-slot="gnt-graph-window-resize-affordance"
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
