import { describe, expect, it } from 'vitest'

import { buildGntCanvasReport, buildGntResultCanvasSource, gntResultCanvasFilename } from './gnt-result-canvas'

describe('GNT result Canvas', () => {
  it('maps family inputs one-to-one without inventing a segregation verdict', () => {
    const report = buildGntCanvasReport(
      {
        analysis_mode: 'family',
        case_text: '进行性肌无力',
        files: [
          { role: 'proband_vcf', workspace_ref: '@file:/work/P01.vcf.gz' },
          { role: 'father_vcf', workspace_ref: '@file:/work/F01.vcf.gz' },
          { role: 'mother_vcf', workspace_ref: '@file:/work/M01.vcf.gz' }
        ],
        reference_genome: 'GRCh38'
      },
      {
        clinical_notice: '研究用途',
        patient: { phenotypes: ['HP:0003323'] },
        pipeline_task_id: 'pipeline-1',
        summary: {
          candidate_variants: [{ classification: 'VUS', gene: 'GENE1', id: 'v1', label: 'c.1A>G' }],
          graph_edge_count: 4,
          graph_node_count: 3,
          modules: {}
        }
      },
      {},
      'tool-call-1'
    )

    expect(report.inputs.files.map(file => file.roleLabel)).toEqual(['先证者', '父亲', '母亲'])
    expect(report.familyEvidence.mapping).toContain('3/3')
    expect(report.familyEvidence.segregation).toContain('未提供明确共分离结论')
    expect(report.limitations.join(' ')).toContain('不能替代独立的共分离验证')
  })

  it('generates a stable safe filename and a Chinese Canvas source without duplicating the raw case text', () => {
    const report = buildGntCanvasReport(
      { analysis_mode: 'phenotype_only', case_text: '</script>敏感病例原文', files: [] },
      { clinical_notice: '仅供科研', patient: {}, summary: {} },
      {},
      'tool/call:你好'
    )

    const source = buildGntResultCanvasSource(report)

    expect(gntResultCanvasFilename('tool/call:你好')).toBe(gntResultCanvasFilename('tool/call:你好'))
    expect(gntResultCanvasFilename('tool/call:你好')).toMatch(/^gnt-result-[a-z0-9_-]+\.canvas\.tsx$/)
    expect(source).toContain('罕见病科研分析结果')
    expect(source).not.toContain('敏感病例原文')
    expect(source).toContain("from '@hermes/canvas'")
  })
})
