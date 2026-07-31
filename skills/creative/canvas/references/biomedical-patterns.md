# Biomedical Canvas patterns

## Contents

- Rare-disease evidence
- Pedigree and sample identity
- Gene and phenotype networks
- Literature and experimental evidence
- Safety and provenance

## Rare-disease evidence

Use a layered composition:

1. Patient and input summary.
2. Phenotype normalization and HPO coverage.
3. Candidate variants and genes with exact evidence.
4. Inheritance and pedigree consistency.
5. Reasoning-module agreement and disagreement.
6. Source files and research-use disclaimer.

When these layers contain user-supplied or tool-derived values, retain their
exact identifiers and values in the artifact. The relationship graph is an
overview; use tables or dedicated detail sections for the complete evidence.
Do not reduce a real case to generic “表型证据 → 候选基因 → 文献证据” nodes.

Show missing modules as unavailable only when that absence matters. Do not show
an empty result as a successful score of zero.

## Pedigree and sample identity

Represent each person and sample separately:

```ts
type PersonSample = {
  personId: string
  role: 'proband' | 'father' | 'mother' | 'sibling' | 'other'
  sampleId: string
  vcfLabel?: string
}
```

Never infer a family relationship from a filename. Never assign one VCF to more
than one person. Surface ambiguous or missing mappings before visualizing
inheritance.

## Gene and phenotype networks

Use distinct node classes:

- Phenotype or HPO term
- Gene
- Variant
- Disease
- Pathway
- Publication

Every edge needs a semantic relationship such as `has phenotype`, `variant in`,
`associated with`, `supports`, or `contradicts`. Avoid unlabeled decorative
connections.

Render directional networks with `EvidenceGraph`. Pass `kind` on every node
and edge so the host applies the shared biomedical palette and evidence style.
Do not manually calculate SVG coordinates for a standard evidence chain.
When the source includes exact ranks, scores, classifications, or evidence
summaries, use the node `metric` and `detail` fields and repeat the untruncated
values in a nearby exact-value section.

Use line style or explicit labels to distinguish:

- Observed patient evidence
- Database association
- Literature evidence
- Model-generated hypothesis

## Literature and experimental evidence

For literature evidence, show citation identifiers and source provenance.
Separate primary experiments from reviews and database summaries.

For experimental plans, separate:

- Hypothesis
- Assay or intervention
- Control
- Readout
- Decision threshold
- Reproducibility requirement

## Safety and provenance

Include a visible statement equivalent to:

> Research use only. This visualization does not constitute a clinical
> diagnosis; qualified professionals must review patient-facing decisions.

Do not expose unnecessary patient identifiers. Prefer de-identified labels and
avoid embedding secrets, API keys, signed URLs, or protected raw records in a
Canvas source file.

If the request contains no real phenotype, gene, variant, disease, or
publication data, produce a visibly illustrative structure with generic
labels. Never use realistic-looking HPO IDs, PMIDs, variant coordinates,
scores, or patient attributes as filler.

If any real phenotype, gene, variant, disease, publication, or score is
present, the artifact is `partial` or `observed`, not `illustrative`. Preserve
the supplied evidence; apply the non-fabrication rule only to fields that were
not supplied or deterministically derived.
