# Canvas visual recipes

## Contents

- Recipe selection
- Data modes and fidelity
- Biomedical evidence chain
- Evidence report
- Comparison and trend
- Quality rules

## Recipe selection

Choose one primary recipe:

- Directional biomedical relationships: `EvidenceGraph`.
- Exact values and classifications: `Table` with a short summary above it.
- Time series or comparison: one chart with a nearby unit/source caption.
- Mixed analysis report: title, primary finding, one main visual, supporting
  table or cards, provenance, and disclaimer.

Do not combine every primitive in one Canvas. Use one primary visual language.

## Data modes and fidelity

Choose the data mode before composing:

| Mode | Use when | Rendering rule |
| --- | --- | --- |
| `observed` | Concrete patient, HPO, gene, variant, PMID, score, or result data is supplied | Preserve exact values and provenance. Use a relationship view plus exact detail. |
| `partial` | Some concrete data exists but one or more material layers are unavailable | Render all supplied values; label only the missing layers as unavailable. |
| `illustrative` | The user asks for a concept or layout without source findings | Use generic structural labels and an explicit illustrative badge. |

Non-fabrication does not mean low information density. In `observed` and
`partial` mode:

- Retain all relevant identifiers, ranks, scores, classifications, units,
  citations, sample mappings, and source labels.
- Use `EvidenceGraph` to explain relationships and `Table` or distinct detail
  sections to expose exact values. Never make users recover exact evidence
  from truncated graph labels.
- Prefer a compact summary row, a substantial primary visual, and two or three
  evidence-detail sections over one tiny diagram surrounded by whitespace.
- Do not cap the number of findings for visual neatness. If the dataset is
  large, show the ranked/high-priority subset in the first viewport and keep
  the complete supplied set in a table or filtered section.

## Biomedical evidence chain

Use this shape when the user asks for a knowledge graph, evidence map,
phenotype-to-gene chain, or literature relationship diagram:

```tsx
import {
  Callout,
  Card,
  CardBody,
  CardHeader,
  EvidenceGraph,
  H1,
  Pill,
  Row,
  Stack,
  Text
} from '@hermes/canvas'

const NODES = [
  {
    id: 'phenotype',
    kind: 'phenotype' as const,
    label: '表型证据',
    subtitle: 'Observed findings'
  },
  {
    id: 'gene',
    kind: 'gene' as const,
    label: '候选基因',
    subtitle: 'Prioritized candidates'
  },
  {
    id: 'literature',
    kind: 'publication' as const,
    label: '文献证据',
    subtitle: 'Traceable sources'
  }
]

const EDGES = [
  {
    from: 'phenotype',
    to: 'gene',
    kind: 'database' as const,
    label: 'associated with'
  },
  {
    from: 'gene',
    to: 'literature',
    kind: 'literature' as const,
    label: 'supported by'
  }
]

export default function EvidenceChainCanvas() {
  return (
    <Stack gap={18}>
      <Stack gap={6}>
        <Row align="center" gap={8}>
          <Pill tone="info" size="sm">结构示意 / Illustrative</Pill>
          <Text size="small" tone="tertiary">No patient data</Text>
        </Row>
        <H1>生物医学证据链</H1>
        <Text tone="secondary">
          从观察到可追溯证据的三层研究结构。
        </Text>
      </Stack>

      <Card>
        <CardHeader>证据关系</CardHeader>
        <CardBody>
          <EvidenceGraph
            ariaLabel="表型到基因再到文献的证据链"
            density="detailed"
            direction="horizontal"
            nodes={NODES}
            edges={EDGES}
          />
        </CardBody>
      </Card>

      <Callout tone="info" title="说明">
        这是结构示意，不包含真实患者、变异、基因评分或文献结论。
      </Callout>
    </Stack>
  )
}
```

Replace generic labels only with data present in the user request or validated
tool output. Keep the illustrative badge when no underlying evidence exists.

## Evidence report

For `observed` and `partial` data, compose in this order:

1. Compact title, data mode, analysis mode, and provenance.
2. A summary row with only supplied or deterministically computed counts.
3. `EvidenceGraph density="detailed"` for directional relationships or one
   chart for a numeric result.
4. Exact-value sections appropriate to the supplied data:
   - Patient/sample mapping.
   - Phenotype and HPO terms.
   - Candidate genes and variants with rank, score, classification, and source.
   - Publications with PMID, evidence role, and provenance.
   - Reasoning-module agreement or disagreement.
5. A missing-data note only for material unavailable layers.
6. Source files, generation metadata, and a research-use disclaimer.

Do not render unavailable module outputs as zero-valued statistics.
Do not omit a supplied HPO term, candidate, PMID, or score because it is already
represented in the graph. The graph and exact-value sections serve different
reading tasks.

Use semantic graph nodes such as:

```tsx
{
  id: providedGene.id,
  kind: 'gene',
  label: providedGene.symbol,
  subtitle: providedGene.variant,
  detail: providedGene.evidenceSummary,
  metric: providedGene.scoreLabel
}
```

The names above stand for values already present in the user input or trusted
tool output. Do not replace them with plausible example identifiers.

## Comparison and trend

- Use `BarChart` for category comparison.
- Use `LineChart` for ordered time or dose series.
- Use `PieChart` only for a small part-to-whole relationship.
- Put metric, unit, source, and time range in nearby `Text`.
- Keep one dominant chart per viewport.

## Quality rules

- Use numeric spacing values such as `gap={12}`.
- Use `Text` sizes only `body` or `small`.
- Use `EvidenceGraph` instead of custom evidence SVG.
- Use `density="detailed"` when nodes have supplied metrics or evidence detail.
- Give every edge a semantic label.
- Omit empty sections.
- Preserve supplied exact data in tables or dedicated detail sections.
- Avoid fabricated identifiers and placeholder scores.
- Require `canvas_artifact.validation.valid=true`.
- Require `canvas_artifact.validation.quality.passed=true`.
