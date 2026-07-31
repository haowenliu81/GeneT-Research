import { describe, expect, it } from 'vitest'

import { validateCanvasSource } from './canvas-compiler'

describe('generated GNT result Canvas', () => {
  it('satisfies the restricted Canvas source contract', async () => {
    // Keep the renderer-only mapper out of the Electron declaration project
    // while still exercising the real module at runtime.
    const mapperPath = '../src/lib/gnt-result-canvas'
    const { buildGntCanvasReport, buildGntResultCanvasSource } = await import(mapperPath)

    const report = buildGntCanvasReport(
      {
        analysis_mode: 'single',
        case_text: '进行性肌无力',
        files: [{ role: 'vcf', workspace_ref: '@file:/work/sample.vcf.gz' }],
        reference_genome: 'GRCh38'
      },
      {
        clinical_notice: '研究用途，不构成临床诊断。',
        patient: { patient_id: 'P01', phenotypes: ['HP:0003323'] },
        pipeline_task_id: 'pipeline-1',
        summary: {
          candidate_variants: [
            { classification: 'VUS', gene: 'GENE1', id: 'chr1:1:A:G', label: 'NM_1:c.1A>G' }
          ],
          graph_edge_count: 5,
          graph_node_count: 4,
          modules: {
            bioreason: { status: 'done' },
            crossvalidation: { status: 'done' },
            medreason: { status: 'done' }
          }
        }
      },
      {},
      'tool-call-1'
    )

    const source = buildGntResultCanvasSource(report)

    expect(() => validateCanvasSource(source)).not.toThrow()
  })
})
