import { describe, expect, it } from 'vitest';

import { assessVisualContract } from '../../../skills/creative/canvas/scripts/validate-canvas';

describe('Canvas biomedical visual contract', () => {
  it('rejects realistic identifiers in illustrative mode', () => {
    const quality = assessVisualContract(`
      import { EvidenceGraph } from '@hermes/canvas'
      const DATA_MODE = 'illustrative'
      const nodes = [{ id: 'hpo', label: 'HP:0000365' }]
      export default function Canvas() {
        return <EvidenceGraph nodes={nodes} edges={[]} />
      }
    `);

    expect(quality.passed).toBe(false);
    expect(quality.warnings.map((warning) => warning.code)).toContain(
      'illustrative_identifier_fabrication_risk',
    );
  });

  it('requires exact-value detail beside a real evidence graph', () => {
    const quality = assessVisualContract(`
      import { EvidenceGraph } from '@hermes/canvas'
      const DATA_MODE = 'observed'
      export default function Canvas() {
        return <EvidenceGraph nodes={[{ id: 'gene', label: 'Supplied gene' }]} edges={[]} />
      }
    `);

    expect(quality.passed).toBe(false);
    expect(quality.warnings.map((warning) => warning.code)).toContain(
      'exact_evidence_detail_missing',
    );
  });

  it('accepts observed evidence with relationship and exact-value views', () => {
    const quality = assessVisualContract(`
      import { EvidenceGraph, Table } from '@hermes/canvas'
      const DATA_MODE = 'observed'
      export default function Canvas() {
        return <>
          <EvidenceGraph nodes={[{ id: 'gene', label: 'Supplied gene' }]} edges={[]} />
          <Table headers={['Gene', 'Score']} rows={providedRows} />
        </>
      }
    `);

    expect(quality).toMatchObject({
      passed: true,
      profile: 'canvas-visual-v0.3.1',
      dataMode: 'observed',
    });
  });
});
