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

  it('expands MedReason / BioReason / CrossValidation details from full module payloads', () => {
    const report = buildGntCanvasReport(
      {
        analysis_mode: 'single',
        case_text: '血脂显著升高',
        files: [{ role: 'vcf', workspace_ref: '@file:sample.vcf.gz' }],
        reference_genome: 'GRCh38'
      },
      {
        clinical_notice: '研究用途',
        patient: { patient_id: 'sample_137', phenotypes: ['HP:0003077'] },
        pipeline_task_id: 'pipeline-rich',
        summary: {
          candidate_variants: [{ classification: 'Pathogenic', gene: 'LDLR', id: 'var:ldlr', label: 'c.1A>G' }],
          graph_edge_count: 2,
          graph_node_count: 3,
          modules: {
            bioreason: { status: 'ok' },
            crossvalidation: { status: 'ok' },
            medreason: { status: 'ok', mode: 'full' }
          }
        }
      },
      {
        result: {
          bioreason: {
            enable_online_search: false,
            module: 'BioReason',
            ok_pair_count: 1,
            pair_count: 1,
            reason_mode: 'llm',
            status: 'ok',
            summary: '完成 1 对 Variant×Disease 推断（成功 1 对）'
          },
          crossvalidation: {
            extraction_gaps: [{ field: 'family_features.consanguinity', impact: '缺上下文', reason: '未提供' }],
            module: 'CrossValidation',
            open_questions: ['是否有家族史？'],
            per_variant_verdicts: 1,
            reporting_plan: {
              candidate_count: 0,
              primary_diagnosis: null,
              rejected_count: 0,
              secondary_count: 0,
              suppressed_count: 0
            },
            status: 'ok'
          },
          medreason: {
            evaluated_model_count: 1,
            final_output: {
              disambiguation_result: { disambiguation_summary: 'Single model — no conflict.', primary_model_id: 'm1' },
              evaluated_models: [
                {
                  clinical_questions: ['LDL-C 是否记录？'],
                  diagnostic_hypothesis: {
                    clinical_reflection_profile: {
                      consistency_evaluation: 'Inconsistent',
                      recommended_classification: 'CANDIDATE_ONLY',
                      reflection_summary: '表型与 FH 经典体征不完全吻合。',
                      status: 'Executed'
                    },
                    pathogenicity_profile: {
                      final_acmg_tier: 'Pathogenic',
                      per_variant_acmg_tier: { 'var:ldlr': 'Pathogenic' },
                      status: 'Executed'
                    },
                    phenotype_profile: {
                      clinical_fit_score: 0.3,
                      conclusion: 'clinical_fit_score=0.30 with hyperlipidemia.',
                      matched_phenotypes: ['Hyperlipidemia (HP:0003077)'],
                      status: 'Executed'
                    }
                  },
                  model_id: 'm1',
                  recommended_classification: 'REVIEW_REQUIRED'
                }
              ],
              open_questions: [{ question: '胰腺炎是否继发于高甘油三酯？' }]
            },
            mode: 'full',
            module: 'MedReason',
            status: 'ok'
          }
        }
      },
      'tool-rich-1'
    )

    const med = report.modules.find(module => module.key === 'medreason')
    const bio = report.modules.find(module => module.key === 'bioreason')
    const cross = report.modules.find(module => module.key === 'crossvalidation')

    expect(med?.stats.some(stat => stat.label === '表型拟合' && stat.value === '0.30')).toBe(true)
    expect(med?.sections.some(section => section.title === '临床反思')).toBe(true)
    expect(med?.sections.some(section => section.title === '开放问题')).toBe(true)
    expect(bio?.headline).toContain('Variant×Disease')
    expect(bio?.stats.some(stat => stat.label === '成功对数' && stat.value === '1/1')).toBe(true)
    expect(cross?.sections.some(section => section.title === '仍待澄清的问题')).toBe(true)
    expect(cross?.sections.some(section => section.title === '报告策略')).toBe(true)
    expect(cross?.headline).toContain('主诊断槽为空')
  })

  it('expands real GeneT full_result payloads into Med/Bio/Cross deep-read sections', () => {
    const report = buildGntCanvasReport(
      {
        analysis_mode: 'single',
        case_text: '血脂升高',
        files: [{ role: 'vcf', workspace_ref: '@file:sample.vcf.gz' }],
        reference_genome: 'GRCh38'
      },
      {
        clinical_notice: '研究用途',
        patient: { patient_id: 'sample_137', phenotypes: ['HP:0003077'] },
        pipeline_task_id: 'pipeline-real',
        summary: {
          candidate_variants: [],
          graph_edge_count: 1,
          graph_node_count: 2,
          modules: {
            bioreason: { status: 'ok' },
            crossvalidation: { status: 'ok' },
            medreason: { mode: 'full', status: 'ok' }
          }
        }
      },
      {
        bioreason: {
          enable_online_search: false,
          ok_pair_count: 1,
          pair_count: 1,
          reason_mode: 'llm',
          status: 'ok',
          summary:
            '完成 1 对 Variant×Disease 推断（成功 1 对），共 1 条机制路径；汇总推断节点 0、边 1；联网搜索=关闭；并行 workers=16；耗时 30.5s'
        },
        crossvalidation: {
          extraction_gaps: [{ field: 'family_features.consanguinity', impact: '缺上下文', reason: '未提供' }],
          open_questions: ['是否有家族史？', '胰腺炎是否继发于高脂血症？'],
          per_variant_verdicts: 1,
          reporting_plan: {
            candidate_count: 0,
            primary_diagnosis: null,
            rejected_count: 0,
            secondary_count: 0,
            suppressed_count: 0
          },
          status: 'ok'
        },
        medreason: {
          evaluated_model_count: 1,
          final_output: {
            evaluated_models: [
              {
                diagnostic_hypothesis: {
                  clinical_reflection_profile: {
                    consistency_evaluation: 'Inconsistent',
                    recommended_classification: 'CANDIDATE_ONLY',
                    reflection_summary: '表型与经典 FH 不完全吻合，需补充体征与家族史。',
                    actionable_recommendation: '建议复核腱黄瘤/角膜弓体征，并完善一级亲属血脂筛查。'
                  },
                  pathogenicity_profile: {
                    final_acmg_tier: 'Pathogenic',
                    per_variant_acmg_tier: { 'var:ldlr': 'Pathogenic' }
                  },
                  phenotype_profile: {
                    clinical_fit_score: 0.15,
                    conclusion: 'clinical_fit_score=0.15 with hyperlipidemia.',
                    matched_phenotypes: ['Hyperlipidemia (HP:0003077)'],
                    unexplained_phenotypes: ['pancreatitis after trauma']
                  },
                  qc_profile: {
                    arbitration_rationale: '专有模型信号冲突：CoT 与判主不一致。',
                    proprietary_signals_summary: '变异质控=真, 判主=阴'
                  }
                },
                model_id: 'm1'
              }
            ],
            open_questions: [{ question: '胰腺炎是否继发于高甘油三酯？' }]
          },
          mode: 'full',
          status: 'ok'
        }
      },
      'tool-real-1'
    )

    const med = report.modules.find(module => module.key === 'medreason')
    const bio = report.modules.find(module => module.key === 'bioreason')
    const cross = report.modules.find(module => module.key === 'crossvalidation')

    expect(med?.sections.map(section => section.title)).toEqual(
      expect.arrayContaining([
        '表型拟合结论',
        '致病性 / ACMG',
        '临床反思',
        '可操作建议（科研）',
        '开放问题',
        '质控仲裁'
      ])
    )
    expect(med?.sections.some(section => section.items?.some(item => item.includes('未解释')))).toBe(true)
    expect(bio?.stats.some(stat => stat.label === '机制路径' && stat.value === '1')).toBe(true)
    expect(bio?.stats.some(stat => stat.label === '耗时' && stat.value === '30.5s')).toBe(true)
    expect(
      cross?.sections.some(section => section.title === '仍待澄清的问题' && (section.items?.length || 0) >= 2)
    ).toBe(true)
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
    expect(source).toContain('推理模块深读')
    expect(source).toContain('ModuleCard')
    expect(source).not.toContain('敏感病例原文')
    expect(source).toContain("from '@hermes/canvas'")
    expect(source).not.toContain('<Text size="sm"')
    expect(source).toContain('<Text size="small"')
    expect(source).toContain('让 GeneT 深入解读')
  })
})
