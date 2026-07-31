# Hermes Canvas component API

## Contents

- Imports
- Layout and typography
- Surfaces and data
- Charts and graphs
- Forms and state
- Host actions

## Imports

Import every primitive from one module:

```tsx
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EvidenceGraph,
  Grid,
  H1,
  H2,
  LineChart,
  Pill,
  Stack,
  Stat,
  Table,
  Text,
  useCanvasAction,
  useCanvasState,
  useHostTheme
} from '@hermes/canvas'
```

## Layout and typography

- `Stack({ children, gap?: number, style? })`
- `Row({ children, gap?: number, align?, justify?, wrap?, style? })`
- `Grid({ children, columns: number, gap?: number, align?, style? })`
- `Spacer()`
- `Divider({ style? })`
- `H1`, `H2`, `H3`
- `Text({ tone?, size?: 'body' | 'small', weight?, italic?, truncate?, style? })`
- `Code({ children, style? })`
- `Link({ children, href, style? })`

## Surfaces and data

- `Card({ children, variant?, size?, collapsible?, defaultOpen?, style? })`
- `CardHeader({ children, trailing?, style? })`
- `CardBody({ children, style? })`
- `Stat({ value, label, tone?, style? })`
- `Pill({ children, tone?, size?, active?, leadingContent?, onClick? })`
- `Callout({ children, title?, tone?, icon?, style? })`
- `Table({ headers, rows, columnAlign?, rowTone?, framed?, striped?,
  stickyHeader?, emptyMessage? })`
- `UsageBar({ segments, total?, showLabels?, style? })`
- `CollapsibleSection`
- `TodoList`, `TodoListCard`
- `DiffView`, `DiffStats`

`Table.rows` is an array of row arrays:

```tsx
<Table
  headers={['Gene', 'Score']}
  rows={[
    ['KMT2D', '0.92'],
    ['KDM6A', '0.78']
  ]}
/>
```

## Charts and graphs

- `LineChart({ categories, series, ... })`
- `BarChart({ categories, series, ... })`
- `PieChart({ data, ... })`
- `EvidenceGraph({ nodes, edges, direction?, density?, ariaLabel?,
  emptyMessage?, style? })`
- `computeDAGLayout({ nodes, edges, direction?, nodeWidth?, nodeHeight?,
  rankGap?, nodeGap?, padding? })`

Chart series use `{ name, data, tone? }`. Keep category and series lengths
aligned. Render a caption near the chart for units and provenance.

Use `EvidenceGraph` for standard directional evidence:

```tsx
<EvidenceGraph
  ariaLabel="Phenotype to literature evidence chain"
  direction="horizontal"
  nodes={[
    { id: 'phenotype', kind: 'phenotype', label: '表型证据', subtitle: 'Observed findings', detail: 'Exact supplied evidence' },
    { id: 'gene', kind: 'gene', label: '候选基因', metric: 'Supplied score' },
    { id: 'literature', kind: 'publication', label: '文献证据' }
  ]}
  edges={[
    { from: 'phenotype', to: 'gene', kind: 'database', label: 'associated with' },
    { from: 'gene', to: 'literature', kind: 'literature', label: 'supported by' }
  ]}
/>
```

Node `kind` values: `phenotype`, `gene`, `variant`, `disease`, `publication`,
`pathway`, `sample`, `other`.

Node display fields are `label`, `subtitle`, `detail`, and `metric`. Use
`density="detailed"` when exact source data supplies a score, rank,
classification, citation role, or compact evidence summary. The default
`density="auto"` switches to the detailed layout when any node has `detail` or
`metric`; use `compact` only for genuinely simple structures.

Edge `kind` values: `observed`, `database`, `literature`, `hypothesis`,
`supports`, `contradicts`.

`EvidenceGraph` owns responsive sizing, arrows, theme colors, truncation,
empty-state handling, and tested node dimensions. Keep full untruncated exact
values in a nearby `Table` or detail section for observed biomedical data.

`computeDAGLayout` is the low-level escape hatch. Its exact contract is:

```ts
const layout = computeDAGLayout({
  nodes: [{ id: 'a' }, { id: 'b' }],
  edges: [{ from: 'a', to: 'b' }],
  direction: 'horizontal',
  nodeWidth: 184,
  nodeHeight: 76
})
```

Directions are only `horizontal` or `vertical`, never `LR` or `TB`.
Returned nodes contain `id`, `x`, `y`, `rank`, and `order`; they do not contain
`width` or `height`. Returned edges contain `from`, `to`, `sourceX`, `sourceY`,
`targetX`, `targetY`, and `isBackEdge`.

## Forms and state

- `Select`
- `Checkbox`
- `Toggle`
- `TextInput`
- `TextArea`
- `Button`
- `IconButton`
- `useCanvasState(key, defaultValue)`
- `useHostTheme()`

State keys must be stable and descriptive:

```tsx
const [selectedGene, setSelectedGene] =
  useCanvasState('selected-gene', 'KMT2D')
```

Use state for filters and presentation. Never make Canvas state the source of
truth for patient or analysis data.

## Host actions

```tsx
const dispatch = useCanvasAction()

dispatch({
  type: 'newComposerChat',
  userPrompt: 'Explain the evidence for KMT2D.'
})

dispatch({
  type: 'openFile',
  path: '/absolute/path/to/pipeline_out.json'
})
```

Supported actions:

- `newComposerChat`
- `openAgent`
- `openFile`

Actions are fire-and-forget. The Canvas must remain understandable if a host
does not implement an action.

## Compiler-safe authoring

Canvas uses a deliberately narrow React/TypeScript subset. The host validates
the source before rendering it.

- Import named values only from `@hermes/canvas`.
- Default-export exactly one component.
- Use finite array transformations for derived data. All loop statements are
  rejected: `for`, `for...of`, `for...in`, `while`, and `do...while`.
- Do not use dynamic imports, `async`/`await`, timers, browser or Node globals,
  network APIs, random values, `dangerouslySetInnerHTML`, or executable/embed
  HTML elements.
- Persist and validate only through `canvas_artifact`. Treat
  `validation.valid=false` as a blocking compiler error and
  `validation.quality.passed=false` as a blocking visual-contract warning.
