import type { CSSProperties } from 'react';

import { computeDAGLayout } from './dag';
import { colorPalette } from './theme';
import { useHostTheme } from './use-tokens';

export type EvidenceNodeKind =
  | 'phenotype'
  | 'gene'
  | 'variant'
  | 'disease'
  | 'publication'
  | 'pathway'
  | 'sample'
  | 'other';

export type EvidenceEdgeKind =
  | 'observed'
  | 'database'
  | 'literature'
  | 'hypothesis'
  | 'supports'
  | 'contradicts';

export interface EvidenceGraphNode {
  id: string;
  label: string;
  subtitle?: string;
  detail?: string;
  metric?: string;
  kind?: EvidenceNodeKind;
}

export interface EvidenceGraphEdge {
  from: string;
  to: string;
  label: string;
  kind?: EvidenceEdgeKind;
}

export interface EvidenceGraphProps {
  nodes: EvidenceGraphNode[];
  edges: EvidenceGraphEdge[];
  direction?: 'horizontal' | 'vertical';
  density?: 'auto' | 'compact' | 'detailed';
  ariaLabel?: string;
  emptyMessage?: string;
  style?: CSSProperties;
}

const COMPACT_NODE_WIDTH = 192;
const COMPACT_NODE_HEIGHT = 82;
const DETAILED_NODE_WIDTH = 224;
const DETAILED_NODE_HEIGHT = 110;

const NODE_COLORS: Record<EvidenceNodeKind, string> = {
  phenotype: colorPalette.green,
  gene: colorPalette.blue,
  variant: colorPalette.orange,
  disease: colorPalette.purple,
  publication: colorPalette.gray,
  pathway: colorPalette.yellow,
  sample: colorPalette.pink,
  other: colorPalette.gray,
};

const EDGE_COLORS: Record<EvidenceEdgeKind, string> = {
  observed: colorPalette.green,
  database: colorPalette.blue,
  literature: colorPalette.purple,
  hypothesis: colorPalette.gray,
  supports: colorPalette.green,
  contradicts: '#CF2D56',
};

const KIND_LABELS: Record<EvidenceNodeKind, string> = {
  phenotype: 'PHENOTYPE',
  gene: 'GENE',
  variant: 'VARIANT',
  disease: 'DISEASE',
  publication: 'PUBLICATION',
  pathway: 'PATHWAY',
  sample: 'SAMPLE',
  other: 'EVIDENCE',
};

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength
    ? value
    : `${value.slice(0, Math.max(1, maxLength - 1))}…`;
}

/**
 * Deterministic, responsive evidence DAG.
 *
 * Canvas authors provide semantic nodes and edges only. This component owns
 * the layout contract, SVG sizing, theme colors, labels, arrow anchors, and
 * empty-state behavior so model-authored canvases cannot accidentally produce
 * a compile-valid but visually blank graph.
 */
export function EvidenceGraph({
  nodes,
  edges,
  direction = 'horizontal',
  density = 'auto',
  ariaLabel = 'Evidence graph',
  emptyMessage = 'No evidence relationships are available.',
  style,
}: EvidenceGraphProps) {
  const theme = useHostTheme();
  const uniqueNodes = nodes.filter(
    (node, index) =>
      Boolean(node.id.trim()) &&
      nodes.findIndex((candidate) => candidate.id === node.id) === index,
  );
  const nodeIds = new Set(uniqueNodes.map((node) => node.id));
  const validEdges = edges.filter(
    (edge) =>
      Boolean(edge.label.trim()) &&
      nodeIds.has(edge.from) &&
      nodeIds.has(edge.to),
  );
  const detailed =
    density === 'detailed' ||
    (density === 'auto' &&
      uniqueNodes.some((node) => Boolean(node.detail || node.metric)));
  const nodeWidth = detailed ? DETAILED_NODE_WIDTH : COMPACT_NODE_WIDTH;
  const nodeHeight = detailed ? DETAILED_NODE_HEIGHT : COMPACT_NODE_HEIGHT;

  if (uniqueNodes.length === 0) {
    return (
      <div
        data-canvas-quality-region="evidence-graph-empty"
        style={{
          border: `1px dashed ${theme.stroke.secondary}`,
          borderRadius: 12,
          color: theme.text.secondary,
          padding: 24,
          textAlign: 'center',
          ...style,
        }}
      >
        {emptyMessage}
      </div>
    );
  }

  const layout = computeDAGLayout({
    nodes: uniqueNodes.map((node) => ({ id: node.id })),
    edges: validEdges.map((edge) => ({ from: edge.from, to: edge.to })),
    direction,
    nodeWidth,
    nodeHeight,
    rankGap: direction === 'horizontal' ? 118 : 82,
    nodeGap: 36,
    padding: 28,
  });
  const nodeById = new Map(uniqueNodes.map((node) => [node.id, node]));
  const edgeByKey = new Map(
    validEdges.map((edge) => [`${edge.from}\u0000${edge.to}`, edge]),
  );
  const markerId = 'hermes-evidence-graph-arrow';

  return (
    <div
      data-canvas-quality-region="evidence-graph"
      data-edge-count={validEdges.length}
      data-node-count={uniqueNodes.length}
      data-density={detailed ? 'detailed' : 'compact'}
      style={{
        background: theme.bg.elevated,
        border: `1px solid ${theme.stroke.tertiary}`,
        borderRadius: 14,
        overflowX: 'auto',
        padding: 8,
        ...style,
      }}
    >
      <svg
        aria-label={ariaLabel}
        role="img"
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        style={{
          display: 'block',
          height: 'auto',
          minWidth: Math.min(layout.width, 520),
          width: '100%',
        }}
      >
        <defs>
          <marker
            id={markerId}
            markerHeight="7"
            markerWidth="8"
            orient="auto"
            refX="7"
            refY="3.5"
          >
            <path d="M 0 0 L 8 3.5 L 0 7 z" fill={theme.text.tertiary} />
          </marker>
        </defs>

        {layout.edges.map((position) => {
          const edge = edgeByKey.get(`${position.from}\u0000${position.to}`);
          if (!edge) return null;
          const color = EDGE_COLORS[edge.kind ?? 'database'];
          const middleX = (position.sourceX + position.targetX) / 2;
          const middleY = (position.sourceY + position.targetY) / 2;
          const label = truncate(edge.label, 28);
          const labelWidth = Math.max(44, label.length * 6.6 + 14);
          const path =
            direction === 'horizontal'
              ? `M ${position.sourceX} ${position.sourceY} C ${middleX} ${position.sourceY}, ${middleX} ${position.targetY}, ${position.targetX} ${position.targetY}`
              : `M ${position.sourceX} ${position.sourceY} C ${position.sourceX} ${middleY}, ${position.targetX} ${middleY}, ${position.targetX} ${position.targetY}`;

          return (
            <g key={`${position.from}-${position.to}-${edge.label}`}>
              <path
                d={path}
                fill="none"
                markerEnd={`url(#${markerId})`}
                opacity={position.isBackEdge ? 0.65 : 0.9}
                stroke={color}
                strokeDasharray={
                  position.isBackEdge || edge.kind === 'hypothesis'
                    ? '5 5'
                    : undefined
                }
                strokeWidth="1.8"
              />
              <rect
                fill={theme.bg.elevated}
                height="20"
                rx="10"
                stroke={theme.stroke.tertiary}
                width={labelWidth}
                x={middleX - labelWidth / 2}
                y={middleY - 10}
              />
              <text
                dominantBaseline="middle"
                fill={theme.text.secondary}
                fontFamily="ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif"
                fontSize="10"
                textAnchor="middle"
                x={middleX}
                y={middleY + 0.5}
              >
                {label}
              </text>
            </g>
          );
        })}

        {layout.nodes.map((position) => {
          const node = nodeById.get(position.id);
          if (!node) return null;
          const kind = node.kind ?? 'other';
          const color = NODE_COLORS[kind];

          return (
            <g key={node.id} data-evidence-node={node.id}>
              <rect
                fill={theme.bg.elevated}
                height={nodeHeight}
                rx="12"
                stroke={theme.stroke.secondary}
                width={nodeWidth}
                x={position.x}
                y={position.y}
              />
              <rect
                fill={color}
                height={nodeHeight - 2}
                opacity="0.9"
                rx="2"
                width="4"
                x={position.x + 1}
                y={position.y + 1}
              />
              <text
                fill={color}
                fontFamily="ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif"
                fontSize="9"
                fontWeight="700"
                letterSpacing="0.7"
                x={position.x + 16}
                y={position.y + 20}
              >
                {KIND_LABELS[kind]}
              </text>
              {detailed && node.metric ? (
                <>
                  <rect
                    fill={color}
                    height="21"
                    opacity="0.1"
                    rx="10.5"
                    width={Math.max(42, truncate(node.metric, 12).length * 6.4 + 16)}
                    x={
                      position.x +
                      nodeWidth -
                      Math.max(42, truncate(node.metric, 12).length * 6.4 + 16) -
                      12
                    }
                    y={position.y + 10}
                  />
                  <text
                    dominantBaseline="middle"
                    fill={color}
                    fontFamily="ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif"
                    fontSize="10"
                    fontWeight="700"
                    textAnchor="middle"
                    x={
                      position.x +
                      nodeWidth -
                      Math.max(42, truncate(node.metric, 12).length * 6.4 + 16) / 2 -
                      12
                    }
                    y={position.y + 20.5}
                  >
                    {truncate(node.metric, 12)}
                  </text>
                </>
              ) : null}
              <text
                fill={theme.text.primary}
                fontFamily="ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif"
                fontSize="14"
                fontWeight="650"
                x={position.x + 16}
                y={position.y + (detailed ? 48 : 46)}
              >
                {truncate(node.label, detailed ? 27 : 23)}
              </text>
              {node.subtitle ? (
                <text
                  fill={theme.text.tertiary}
                  fontFamily="ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif"
                  fontSize="10.5"
                  x={position.x + 16}
                  y={position.y + (detailed ? 70 : 65)}
                >
                  {truncate(node.subtitle, detailed ? 33 : 29)}
                </text>
              ) : null}
              {detailed && node.detail ? (
                <text
                  fill={theme.text.secondary}
                  fontFamily="ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif"
                  fontSize="10.5"
                  fontWeight="550"
                  x={position.x + 16}
                  y={position.y + 91}
                >
                  {truncate(node.detail, 34)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
