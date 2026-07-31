import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EvidenceGraph } from '../src';
import { CanvasRoot } from '../src/runtime';

function GraphRoot({ children }: { children: ReactNode }) {
  return <CanvasRoot defaultColorScheme="light">{children}</CanvasRoot>;
}

describe('EvidenceGraph', () => {
  it('renders a deterministic horizontal biomedical evidence chain', () => {
    const { container } = render(
      <EvidenceGraph
        ariaLabel="Phenotype to literature evidence"
        nodes={[
          {
            id: 'phenotype',
            kind: 'phenotype',
            label: 'Hearing loss',
            subtitle: 'HP:0000365',
            detail: 'Observed in the proband',
            metric: '4/4 terms',
          },
          { id: 'gene', kind: 'gene', label: 'USH2A' },
          {
            id: 'publication',
            kind: 'publication',
            label: 'PMID: 20301515',
          },
        ]}
        edges={[
          {
            from: 'phenotype',
            to: 'gene',
            kind: 'database',
            label: 'associated with',
          },
          {
            from: 'gene',
            to: 'publication',
            kind: 'literature',
            label: 'supported by',
          },
        ]}
      />,
      { wrapper: GraphRoot },
    );

    const graph = container.querySelector(
      '[data-canvas-quality-region="evidence-graph"]',
    );
    const svg = screen.getByRole('img', {
      name: 'Phenotype to literature evidence',
    });

    expect(graph).toHaveAttribute('data-node-count', '3');
    expect(graph).toHaveAttribute('data-edge-count', '2');
    expect(graph).toHaveAttribute('data-density', 'detailed');
    expect(svg.getAttribute('viewBox')).toMatch(/^0 0 \d+ \d+$/);
    expect(container.querySelectorAll('[data-evidence-node]')).toHaveLength(3);
    expect(screen.getByText('associated with')).toBeInTheDocument();
    expect(screen.getByText('supported by')).toBeInTheDocument();
    expect(screen.getByText('4/4 terms')).toBeInTheDocument();
    expect(screen.getByText('Observed in the proband')).toBeInTheDocument();
  });

  it('keeps simple structures compact unless detailed density is requested', () => {
    const { container } = render(
      <EvidenceGraph
        nodes={[{ id: 'gene', kind: 'gene', label: 'Candidate gene' }]}
        edges={[]}
      />,
      { wrapper: GraphRoot },
    );

    expect(
      container.querySelector('[data-canvas-quality-region="evidence-graph"]'),
    ).toHaveAttribute('data-density', 'compact');
  });

  it('drops dangling edges and shows an explicit empty state', () => {
    const first = render(
      <EvidenceGraph
        nodes={[{ id: 'gene', kind: 'gene', label: 'KMT2D' }]}
        edges={[
          {
            from: 'gene',
            to: 'missing',
            kind: 'hypothesis',
            label: 'candidate',
          },
        ]}
      />,
      { wrapper: GraphRoot },
    );

    expect(
      first.container.querySelector(
        '[data-canvas-quality-region="evidence-graph"]',
      ),
    ).toHaveAttribute('data-edge-count', '0');

    first.unmount();
    render(
      <EvidenceGraph
        emptyMessage="No verified relationships"
        nodes={[]}
        edges={[]}
      />,
      { wrapper: GraphRoot },
    );

    expect(screen.getByText('No verified relationships')).toBeInTheDocument();
  });
});
