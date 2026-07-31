import { describe, expect, it } from 'vitest'

import { buildGntAgentPrompt, type GntAttachmentLike, reconcileGntRoles, validateGntSubmission } from './gnt-pipeline'

const file = (label: string, extra: Partial<GntAttachmentLike> = {}): GntAttachmentLike => ({
  kind: 'file',
  label,
  ...extra
})

describe('GNT Pipeline composer contract', () => {
  it('assigns trio roles predictably and preserves valid manual choices', () => {
    const assigned = reconcileGntRoles([file('proband.vcf.gz'), file('father.vcf'), file('mother.vcf.gz')], 'family')

    expect(assigned.map(item => item.gntRole)).toEqual(['proband_vcf', 'father_vcf', 'mother_vcf'])

    const swapped = reconcileGntRoles(
      [
        file('sample-a.vcf', { gntRole: 'mother_vcf' }),
        file('sample-b.vcf', { gntRole: 'proband_vcf' }),
        file('sample-c.vcf', { gntRole: 'father_vcf' })
      ],
      'family'
    )

    expect(swapped.map(item => item.gntRole)).toEqual(['mother_vcf', 'proband_vcf', 'father_vcf'])
  })

  it('rejects incomplete VCF mode input but accepts phenotype-only cases', () => {
    expect(
      validateGntSubmission('progressive weakness', [], {
        enabled: true,
        analysisMode: 'single',
        referenceGenome: 'auto'
      })
    ).toEqual({ error: '单样本模式需要上传 1 个 .vcf 或 .vcf.gz 文件。' })

    expect(
      validateGntSubmission('developmental delay', [], {
        enabled: true,
        analysisMode: 'phenotype_only',
        referenceGenome: 'auto'
      })
    ).toEqual({ context: { analysisMode: 'phenotype_only', referenceGenome: 'auto' } })
  })

  it('enforces an exact one-to-one trio role assignment', () => {
    const settings = {
      enabled: true,
      analysisMode: 'family' as const,
      referenceGenome: 'GRCh38' as const
    }

    expect(
      validateGntSubmission(
        'trio case',
        [
          file('child.vcf.gz', { gntRole: 'proband_vcf' }),
          file('father.vcf.gz', { gntRole: 'father_vcf' }),
          file('mother.vcf.gz', { gntRole: 'father_vcf' })
        ],
        settings
      )
    ).toEqual({ error: '请为每个 VCF 指定唯一的样本角色。' })

    expect(
      validateGntSubmission(
        'trio case',
        [
          file('child.vcf.gz', { gntRole: 'proband_vcf' }),
          file('father.vcf.gz', { gntRole: 'father_vcf' }),
          file('mother.vcf.gz', { gntRole: 'mother_vcf' }),
          file('extra.vcf.gz')
        ],
        settings
      )
    ).toEqual({ error: '家系模式需要上传先证者、父亲、母亲共 3 个 VCF 文件。' })

    expect(
      validateGntSubmission(
        'trio case',
        [
          file('child.vcf.gz', { gntRole: 'proband_vcf' }),
          file('father.vcf.gz', { gntRole: 'father_vcf' }),
          file('mother.vcf.gz', { gntRole: 'mother_vcf' })
        ],
        settings
      )
    ).toEqual({ context: { analysisMode: 'family', referenceGenome: 'GRCh38' } })
  })

  it('builds an Agent-only request from staged workspace refs in canonical role order', () => {
    const prompt = buildGntAgentPrompt(
      'child with seizures',
      [
        file('mother.vcf.gz', { gntRole: 'mother_vcf', refText: '@file:.hermes/uploads/mother.vcf.gz' }),
        file('proband.vcf.gz', { gntRole: 'proband_vcf', refText: '@file:.hermes/uploads/proband.vcf.gz' }),
        file('father.vcf.gz', { gntRole: 'father_vcf', refText: '@file:.hermes/uploads/father.vcf.gz' })
      ],
      { analysisMode: 'family', referenceGenome: 'GRCh38' }
    )

    const jsonLine = prompt.split('\n').find(line => line.startsWith('{'))
    const request = JSON.parse(jsonLine ?? '{}')

    expect(request.analysis_mode).toBe('family')
    expect(request.reference_genome).toBe('GRCh38')
    expect(request.files.map((item: { role: string }) => item.role)).toEqual([
      'proband_vcf',
      'father_vcf',
      'mother_vcf'
    ])
    expect(prompt).not.toContain('/Users/')
    expect(prompt.match(/gnt_pipeline_diagnose/g)).toHaveLength(1)
    expect(prompt).toContain('skill="GeneT"')
    expect(prompt).toContain('Primary interface: GeneT skill')
  })
})
