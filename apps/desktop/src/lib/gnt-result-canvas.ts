type JsonRecord = Record<string, unknown>

export interface GntCanvasInputFile {
  filename: string
  role: string
  roleLabel: string
}

export interface GntCanvasCandidate {
  acmg: string
  gene: string
  id: string
  inheritance: string
  label: string
  phenotypeMatch: string
}

export type GntCanvasTone = 'success' | 'warning' | 'info' | 'neutral' | 'danger'

export interface GntCanvasModuleStat {
  label: string
  value: string
}

export interface GntCanvasModuleSection {
  body?: string
  items?: string[]
  title: string
  tone?: GntCanvasTone
}

export interface GntCanvasModule {
  detail: string
  headline: string
  highlights: string[]
  index: string
  key: string
  label: string
  sections: GntCanvasModuleSection[]
  stats: GntCanvasModuleStat[]
  status: string
  statusTone: GntCanvasTone
  subtitle: string
}

export interface GntCanvasReport {
  artifacts: Array<{ filename: string; key: string }>
  candidates: GntCanvasCandidate[]
  clinical: Array<{ label: string; value: string }>
  familyEvidence: {
    mapping: string
    segregation: string
  }
  inputs: {
    caseTextLength: number
    files: GntCanvasInputFile[]
    mode: string
    referenceGenome: string
  }
  limitations: string[]
  metrics: {
    candidateCount: number
    graphEdgeCount: number
    graphNodeCount: number
    phenotypeCount: number
  }
  modules: GntCanvasModule[]
  notice: string
  patientId: string
  phenotypes: string[]
  pipelineTaskId: string
  schemaVersion: 'gnt-canvas-v1'
  toolCallId: string
}

const MODE_LABELS: Record<string, string> = {
  family: '家系 Trio',
  phenotype_only: '仅病例',
  single: '单样本 VCF'
}

const ROLE_LABELS: Record<string, string> = {
  father_vcf: '父亲',
  mother_vcf: '母亲',
  proband_vcf: '先证者',
  vcf: '受检样本'
}

const MODULE_META: Record<string, { index: string; label: string; subtitle: string }> = {
  bioreason: { index: '05', label: 'BioReason', subtitle: '生物学机制推理' },
  crossvalidation: { index: '06', label: 'CrossValidation', subtitle: '交叉验证与报告策略' },
  medreason: { index: '04', label: 'MedReason', subtitle: '医学 / 临床推理' }
}

const asRecord = (value: unknown): JsonRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : {}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

function text(value: unknown, limit = 240): string {
  const normalized = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim()

  return normalized.slice(0, limit)
}

function longText(value: unknown, limit = 720): string {
  const normalized = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim()

  if (!normalized) {
    return ''
  }

  if (normalized.length <= limit) {
    return normalized
  }

  return `${normalized.slice(0, limit - 1)}…`
}

function number(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function scalar(value: unknown): string {
  if (['string', 'number', 'boolean'].includes(typeof value)) {
    return text(value)
  }

  return ''
}

function filename(value: unknown): string {
  const raw = text(value, 1000)
    .replace(/^@(?:file)?:?/i, '')
    .replace(/^file:\/\//i, '')

  const parts = raw.split(/[\\/]/).filter(Boolean)

  return text(parts.at(-1) || raw, 160) || '未命名文件'
}

function fnv1a(value: string): string {
  let hash = 0x811c9dc5

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }

  return (hash >>> 0).toString(36)
}

export function gntResultCanvasFilename(toolCallId: string): string {
  const raw = toolCallId.trim() || 'result'

  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)

  return `gnt-result-${slug || 'task'}-${fnv1a(raw)}.canvas.tsx`
}

function statusTone(status: string): GntCanvasTone {
  const normalized = status.toLowerCase()

  if (['ok', 'done', 'complete', 'completed', 'success'].includes(normalized)) {
    return 'success'
  }

  if (['error', 'failed', 'timeout'].includes(normalized)) {
    return 'danger'
  }

  if (normalized === 'partial_success' || normalized === 'running') {
    return 'info'
  }

  if (normalized === 'skipped') {
    return 'warning'
  }

  return 'neutral'
}

function stringList(value: unknown, limit = 12, itemLimit = 220): string[] {
  return asArray(value)
    .map(item => {
      if (typeof item === 'string') {
        return text(item, itemLimit)
      }

      const record = asRecord(item)

      return (
        text(record.question || record.field || record.statement || record.summary || record.label, itemLimit) ||
        text(JSON.stringify(item), itemLimit)
      )
    })
    .filter(Boolean)
    .slice(0, limit)
}

function gapItems(value: unknown, limit = 8): string[] {
  return asArray(value)
    .map(item => {
      if (typeof item === 'string') {
        return text(item, 280)
      }

      const record = asRecord(item)
      const field = text(record.field, 120)
      const reason = text(record.reason, 180)
      const impact = text(record.impact, 160)
      const parts = [field, reason, impact].filter(Boolean)

      return parts.join(' · ')
    })
    .filter(Boolean)
    .slice(0, limit)
}

function candidateDetail(candidate: JsonRecord, graphNodes: JsonRecord): GntCanvasCandidate {
  const node = asRecord(graphNodes[text(candidate.id, 160)])
  const properties = asRecord(node.properties || node.props)
  const genomics37 = asRecord(properties.genomics_37 || properties.GRCh37)

  const phenotypeMatch = text(
    candidate.phenotype_match ||
      candidate.phenotype_score ||
      properties.phenotype_match ||
      properties.phenotype_score ||
      properties.hpo_score
  )

  return {
    acmg:
      text(
        candidate.classification || properties.clinical_significance || properties.classification || genomics37.CLNSIG
      ) || '待复核',
    gene: text(candidate.gene || properties.gene_symbol || genomics37.Symbol || genomics37.Gene, 64) || '—',
    id: text(candidate.id, 160) || '—',
    inheritance:
      text(
        candidate.inheritance ||
          properties.inheritance ||
          properties.inheritance_model ||
          properties.mode_of_inheritance
      ) || '未提供',
    label: text(candidate.label || node.label || properties.hgvs, 200) || text(candidate.id, 160) || '—',
    phenotypeMatch: phenotypeMatch || '未量化'
  }
}

function pickPrimaryModel(finalOutput: JsonRecord): JsonRecord {
  const models = asArray(finalOutput.evaluated_models).map(asRecord)
  const disambiguation = asRecord(finalOutput.disambiguation_result)
  const primaryId = text(disambiguation.primary_model_id, 120)

  if (primaryId) {
    const matched = models.find(model => text(model.model_id, 120) === primaryId)

    if (matched) {
      return matched
    }
  }

  return models[0] || {}
}

function buildMedReasonModule(compact: JsonRecord, fullModule: JsonRecord): GntCanvasModule {
  const meta = MODULE_META.medreason
  const status = text(compact.status || fullModule.status, 64) || '未提供'
  const mode = text(compact.mode || fullModule.mode, 64)
  const message = text(
    compact.message || fullModule.message || fullModule.error || fullModule.reason || fullModule.note,
    400
  )
  const finalOutput = asRecord(fullModule.final_output)
  const hasFinal = Object.keys(finalOutput).length > 0
  const model = pickPrimaryModel(finalOutput)
  const hypothesis = asRecord(model.diagnostic_hypothesis)
  const phenotype = asRecord(hypothesis.phenotype_profile)
  const pedigree = asRecord(hypothesis.pedigree_and_allelic_profile)
  const pathogenicity = asRecord(hypothesis.pathogenicity_profile)
  const reflection = asRecord(hypothesis.clinical_reflection_profile)
  const qc = asRecord(hypothesis.qc_profile)
  const disambiguation = asRecord(finalOutput.disambiguation_result)

  const fitScore = number(phenotype.clinical_fit_score)
  const recommended = text(
    reflection.recommended_classification ||
      model.recommended_classification ||
      qc.recommended_classification,
    80
  )
  const acmgTier = text(pathogenicity.final_acmg_tier, 80)
  const consistency = text(reflection.consistency_evaluation, 80)

  const stats: GntCanvasModuleStat[] = [
    { label: '状态', value: status },
    ...(mode ? [{ label: '模式', value: mode }] : []),
    ...(number(compact.variant_count || fullModule.variant_count)
      ? [{ label: '评估变异', value: String(number(compact.variant_count || fullModule.variant_count)) }]
      : []),
    ...(number(compact.gene_count || fullModule.gene_count)
      ? [{ label: '涉及基因', value: String(number(compact.gene_count || fullModule.gene_count)) }]
      : []),
    ...(number(fullModule.evaluated_model_count) || asArray(finalOutput.evaluated_models).length
      ? [
          {
            label: '评估模型',
            value: String(
              number(fullModule.evaluated_model_count) || asArray(finalOutput.evaluated_models).length
            )
          }
        ]
      : []),
    ...(phenotype.clinical_fit_score != null && phenotype.clinical_fit_score !== ''
      ? [{ label: '表型拟合', value: fitScore.toFixed(2) }]
      : []),
    ...(acmgTier ? [{ label: 'ACMG 层级', value: acmgTier }] : []),
    ...(recommended ? [{ label: '建议分级', value: recommended }] : [])
  ]

  const highlights = [
    ...stringList(fullModule.seed_types || asRecord(finalOutput.feature_layer_snapshot).model_seeds, 6, 80),
    ...stringList(phenotype.matched_phenotypes, 6, 100),
    ...(consistency ? [consistency] : []),
    ...(acmgTier ? [`ACMG ${acmgTier}`] : [])
  ].filter(Boolean)

  const sections: GntCanvasModuleSection[] = []

  if (message && !hasFinal) {
    sections.push({ title: '运行说明', body: message, tone: statusTone(status) === 'danger' ? 'warning' : 'neutral' })
  }

  if (longText(phenotype.conclusion, 640)) {
    const unexplained = stringList(phenotype.unexplained_phenotypes, 6, 160).map(
      item => `未解释：${item}`
    )

    sections.push({
      title: '表型拟合结论',
      body: longText(phenotype.conclusion, 640),
      items: [
        ...stringList(phenotype.matched_phenotypes, 8, 160).map(item => `匹配：${item}`),
        ...unexplained
      ].slice(0, 12),
      tone: fitScore >= 0.6 ? 'success' : fitScore > 0 ? 'warning' : 'neutral'
    })
  }

  if (longText(pedigree.conclusion, 360) || text(pedigree.family_concordance_status, 80)) {
    sections.push({
      title: '家系 / 等位基因画像',
      body: longText(pedigree.conclusion, 420),
      items: [
        text(pedigree.family_concordance_status, 80)
          ? `家系一致性：${text(pedigree.family_concordance_status, 80)}`
          : '',
        text(pedigree.allelic_phase_status, 80) ? `等位相位：${text(pedigree.allelic_phase_status, 80)}` : '',
        text(pedigree.moi_conformance_status, 80)
          ? `遗传模式符合：${text(pedigree.moi_conformance_status, 80)}`
          : ''
      ].filter(Boolean),
      tone: 'info'
    })
  }

  const variantTiers = Object.entries(asRecord(pathogenicity.per_variant_acmg_tier))
    .map(([variantId, tier]) => `${text(variantId, 80)} → ${text(tier, 40)}`)
    .filter(Boolean)
    .slice(0, 8)

  const hitRules = Object.entries(asRecord(pathogenicity.acmg_hit_rules))
    .map(([variantId, rules]) => `${text(variantId, 80)}：${stringList(rules, 6, 40).join(', ')}`)
    .filter(Boolean)
    .slice(0, 8)

  if (acmgTier || variantTiers.length || longText(pathogenicity.conclusion, 200)) {
    sections.push({
      title: '致病性 / ACMG',
      body: longText(pathogenicity.conclusion, 520),
      items: [...(acmgTier ? [`综合层级：${acmgTier}`] : []), ...variantTiers, ...hitRules].slice(0, 10),
      tone: 'info'
    })
  }

  if (longText(reflection.reflection_summary, 200) || consistency || recommended) {
    sections.push({
      title: '临床反思',
      body: longText(reflection.reflection_summary, 720),
      items: [
        consistency ? `一致性：${consistency}` : '',
        recommended ? `建议分级：${recommended}` : ''
      ].filter(Boolean),
      tone: consistency.toLowerCase() === 'inconsistent' ? 'warning' : 'neutral'
    })
  }

  if (longText(reflection.actionable_recommendation, 120)) {
    sections.push({
      title: '可操作建议（科研）',
      body: longText(reflection.actionable_recommendation, 720),
      tone: 'info'
    })
  }

  if (longText(qc.proprietary_signals_summary, 120) || longText(qc.arbitration_rationale, 120)) {
    sections.push({
      title: '质控仲裁',
      body: longText(qc.arbitration_rationale || qc.proprietary_signals_summary, 720),
      items: stringList(
        [qc.proprietary_signals_summary].filter(Boolean).map(item => text(item, 220)),
        3,
        220
      ),
      tone: 'warning'
    })
  }

  const openQuestions = [
    ...stringList(model.clinical_questions, 8, 220),
    ...stringList(finalOutput.open_questions, 8, 220),
    ...stringList(reflection.open_questions, 4, 220),
    ...stringList(qc.open_questions, 4, 220)
  ]
  const uniqueQuestions = [...new Set(openQuestions)].slice(0, 10)

  if (uniqueQuestions.length) {
    sections.push({ title: '开放问题', items: uniqueQuestions, tone: 'warning' })
  }

  const gaps = [
    ...gapItems(finalOutput.extraction_gaps, 6),
    ...gapItems(finalOutput.engineering_gaps, 4),
    ...gapItems(fullModule.extraction_gaps, 4)
  ]

  if (gaps.length) {
    sections.push({ title: '证据缺口', items: [...new Set(gaps)].slice(0, 10), tone: 'warning' })
  }

  if (text(disambiguation.disambiguation_summary, 200)) {
    sections.push({
      title: '模型消歧',
      body: longText(disambiguation.disambiguation_summary, 360),
      tone: 'neutral'
    })
  }

  if (!sections.length) {
    sections.push({
      title: '摘要',
      body: message || 'MedReason 未返回可展示的详细结论；这表示本阶段证据缺失，不代表阴性结果。',
      tone: 'neutral'
    })
  }

  const headline =
    longText(reflection.reflection_summary, 160) ||
    longText(phenotype.conclusion, 160) ||
    message ||
    (hasFinal ? 'MedReason 已返回结构化临床推理结果' : 'MedReason 未返回详细 final_output')

  const detail = [mode, acmgTier && `ACMG ${acmgTier}`, recommended, fitScore ? `拟合 ${fitScore.toFixed(2)}` : '']
    .filter(Boolean)
    .join(' · ')

  return {
    detail: detail || '未返回量化摘要',
    headline,
    highlights: highlights.slice(0, 10),
    index: meta.index,
    key: 'medreason',
    label: meta.label,
    sections,
    stats,
    status,
    statusTone: statusTone(status),
    subtitle: meta.subtitle
  }
}

function parseBioReasonMetrics(summary: string): {
  duration?: string
  edges?: number
  nodes?: number
  paths?: number
} {
  const paths = summary.match(/共\s*(\d+)\s*条机制路径/)
  const nodes = summary.match(/节点\s*(\d+)/)
  const edges = summary.match(/边\s*(\d+)/)
  const duration = summary.match(/耗时\s*([\d.]+s)/)

  return {
    ...(paths ? { paths: Number(paths[1]) } : {}),
    ...(nodes ? { nodes: Number(nodes[1]) } : {}),
    ...(edges ? { edges: Number(edges[1]) } : {}),
    ...(duration ? { duration: duration[1] } : {})
  }
}

function buildBioReasonModule(compact: JsonRecord, fullModule: JsonRecord): GntCanvasModule {
  const meta = MODULE_META.bioreason
  const status = text(compact.status || fullModule.status, 64) || '未提供'
  const rawSummary = text(fullModule.summary || compact.message || fullModule.message, 1200)
  const summary = longText(rawSummary, 520)
  const reasonMode = text(fullModule.reason_mode || compact.mode, 64)
  const pairCount = number(fullModule.pair_count ?? compact.variant_count)
  const okPairs = number(fullModule.ok_pair_count)
  const online = fullModule.enable_online_search
  const metrics = parseBioReasonMetrics(rawSummary)

  const stats: GntCanvasModuleStat[] = [
    { label: '状态', value: status },
    ...(reasonMode ? [{ label: '推理模式', value: reasonMode }] : []),
    ...(pairCount ? [{ label: 'Variant×Disease', value: String(pairCount) }] : []),
    ...(okPairs || pairCount ? [{ label: '成功对数', value: `${okPairs || 0}/${pairCount || okPairs || 0}` }] : []),
    ...(metrics.paths != null ? [{ label: '机制路径', value: String(metrics.paths) }] : []),
    ...(metrics.nodes != null ? [{ label: '推断节点', value: String(metrics.nodes) }] : []),
    ...(metrics.edges != null ? [{ label: '推断边', value: String(metrics.edges) }] : []),
    ...(metrics.duration ? [{ label: '耗时', value: metrics.duration }] : []),
    {
      label: '联网搜索',
      value: online === true ? '开启' : online === false ? '关闭' : '未提供'
    }
  ]

  const sections: GntCanvasModuleSection[] = []

  if (summary) {
    sections.push({
      title: '机制推断摘要',
      body: summary,
      items: [
        pairCount ? `完成 ${okPairs || 0}/${pairCount} 对 Variant×Disease 推断` : '',
        metrics.paths != null ? `机制路径 ${metrics.paths} 条` : '',
        metrics.nodes != null || metrics.edges != null
          ? `汇总推断节点 ${metrics.nodes ?? '—'}、边 ${metrics.edges ?? '—'}`
          : '',
        online === true ? '已启用联网搜索补充文献/机制线索' : online === false ? '未启用联网搜索' : ''
      ].filter(Boolean),
      tone: 'info'
    })
  }

  const note = text(fullModule.note || compact.message || fullModule.message, 360)

  if (note && note !== rawSummary && note !== summary) {
    sections.push({ title: '运行说明', body: note, tone: statusTone(status) === 'danger' ? 'warning' : 'neutral' })
  }

  if (!sections.length) {
    sections.push({
      title: '摘要',
      body:
        statusTone(status) === 'success'
          ? '生物学机制推理已完成，但未返回可展示的文本摘要。'
          : 'BioReason 暂无可展示结果；若状态为失败/跳过，表示本阶段证据缺失而非阴性发现。',
      tone: 'neutral'
    })
  }

  sections.push({
    title: '产物边界',
    body: '详细机制路径与动态图谱更新保存在 Pipeline 服务端产物中；Canvas 只展示已返回的结构化摘要，不推断未给出的通路细节。',
    tone: 'neutral'
  })

  const headline =
    summary ||
    (pairCount
      ? `完成 ${okPairs || 0}/${pairCount} 对 Variant×Disease 生物学机制推断`
      : 'BioReason 结果摘要')

  return {
    detail:
      [reasonMode, pairCount ? `${okPairs || 0}/${pairCount} 对` : '', metrics.paths != null ? `${metrics.paths} 路径` : '']
        .filter(Boolean)
        .join(' · ') || '未返回量化摘要',
    headline,
    highlights: [
      reasonMode,
      pairCount ? `${okPairs || 0}/${pairCount} 成功` : '',
      metrics.paths != null ? `${metrics.paths} 条路径` : '',
      online === true ? '联网' : online === false ? '离线推断' : ''
    ]
      .filter(Boolean)
      .slice(0, 6),
    index: meta.index,
    key: 'bioreason',
    label: meta.label,
    sections,
    stats,
    status,
    statusTone: statusTone(status),
    subtitle: meta.subtitle
  }
}

function buildCrossValidationModule(compact: JsonRecord, fullModule: JsonRecord): GntCanvasModule {
  const meta = MODULE_META.crossvalidation
  const status = text(compact.status || fullModule.status, 64) || '未提供'
  const plan = asRecord(fullModule.reporting_plan)
  const message = text(
    compact.message || fullModule.message || fullModule.error || fullModule.reason || fullModule.note,
    400
  )
  const segregation = text(
    fullModule.segregation || fullModule.segregation_status || fullModule.verdict || fullModule.conclusion,
    400
  )
  const verdictCount = number(fullModule.per_variant_verdicts)

  const stats: GntCanvasModuleStat[] = [
    { label: '状态', value: status },
    ...(verdictCount ? [{ label: '变异裁决', value: String(verdictCount) }] : []),
    ...(plan.primary_diagnosis != null
      ? [{ label: '主诊断槽', value: text(plan.primary_diagnosis, 80) || '空' }]
      : []),
    ...(plan.candidate_count != null ? [{ label: '候选', value: String(number(plan.candidate_count)) }] : []),
    ...(plan.secondary_count != null ? [{ label: '次要', value: String(number(plan.secondary_count)) }] : []),
    ...(plan.suppressed_count != null ? [{ label: '抑制', value: String(number(plan.suppressed_count)) }] : []),
    ...(plan.rejected_count != null ? [{ label: '拒绝', value: String(number(plan.rejected_count)) }] : [])
  ]

  const sections: GntCanvasModuleSection[] = []

  if (status.toLowerCase() === 'skipped') {
    sections.push({
      title: '未执行原因',
      body: message || '上游条件未满足，交叉验证未执行。',
      tone: 'warning'
    })
  } else if (message) {
    sections.push({ title: '运行说明', body: message, tone: 'neutral' })
  }

  if (segregation) {
    sections.push({ title: '共分离 / 裁决摘要', body: segregation, tone: 'info' })
  }

  if (Object.keys(plan).length) {
    sections.push({
      title: '报告策略',
      body: '基于 CrossValidation 返回的 reporting_plan；未返回的槽位保持为空，不补全诊断。',
      items: [
        `主诊断：${text(plan.primary_diagnosis, 120) || '未给出（槽位为空）'}`,
        `次要 ${number(plan.secondary_count)} · 候选 ${number(plan.candidate_count)} · 抑制 ${number(
          plan.suppressed_count
        )} · 拒绝 ${number(plan.rejected_count)}`
      ],
      tone: text(plan.primary_diagnosis, 40) ? 'success' : 'warning'
    })
  }

  const questions = stringList(fullModule.open_questions, 12, 260)

  if (questions.length) {
    sections.push({ title: '仍待澄清的问题', items: questions, tone: 'warning' })
  }

  const gaps = gapItems(fullModule.extraction_gaps, 10)

  if (gaps.length) {
    sections.push({ title: '交叉验证证据缺口', items: gaps, tone: 'warning' })
  }

  if (!sections.length) {
    sections.push({
      title: '摘要',
      body: 'CrossValidation 未返回可展示细节。',
      tone: 'neutral'
    })
  }

  const primary = text(plan.primary_diagnosis, 80)
  const headline =
    segregation ||
    message ||
    (primary
      ? `主诊断槽：${primary}`
      : verdictCount || questions.length
        ? `主诊断槽为空 · ${verdictCount || 0} 个变异裁决 · ${questions.length} 个开放问题`
        : '交叉验证结果')

  return {
    detail:
      [
        primary ? `主诊断 ${primary}` : '主诊断槽为空',
        verdictCount ? `${verdictCount} 个裁决` : '',
        questions.length ? `${questions.length} 问` : '',
        segregation.slice(0, 60)
      ]
        .filter(Boolean)
        .join(' · ') || '未返回量化摘要',
    headline,
    highlights: [
      verdictCount ? `${verdictCount} 个裁决` : '',
      primary ? '含主诊断槽' : '主诊断槽为空',
      questions.length ? `${questions.length} 个开放问题` : '',
      gaps.length ? `${gaps.length} 个证据缺口` : ''
    ].filter(Boolean),
    index: meta.index,
    key: 'crossvalidation',
    label: meta.label,
    sections,
    stats,
    status,
    statusTone: statusTone(status),
    subtitle: meta.subtitle
  }
}

function moduleDetail(key: string, compact: JsonRecord, full: JsonRecord): GntCanvasModule {
  const fullModule = asRecord(full[key])

  if (key === 'medreason') {
    return buildMedReasonModule(compact, fullModule)
  }

  if (key === 'bioreason') {
    return buildBioReasonModule(compact, fullModule)
  }

  if (key === 'crossvalidation') {
    return buildCrossValidationModule(compact, fullModule)
  }

  const meta = MODULE_META[key] || { index: '—', label: key, subtitle: key }
  const status = text(compact.status || fullModule.status, 64) || '未提供'

  return {
    detail: '未返回量化摘要',
    headline: '无详细结果',
    highlights: [],
    index: meta.index,
    key,
    label: meta.label,
    sections: [{ title: '摘要', body: '未识别的模块结构', tone: 'neutral' }],
    stats: [{ label: '状态', value: status }],
    status,
    statusTone: statusTone(status),
    subtitle: meta.subtitle
  }
}

export function buildGntCanvasReport(
  argsValue: unknown,
  normalizedValue: unknown,
  fullTaskValue: unknown,
  toolCallId: string
): GntCanvasReport {
  const args = asRecord(argsValue)
  const normalized = asRecord(normalizedValue)
  const summary = asRecord(normalized.summary)
  const patient = asRecord(normalized.patient)
  const fullTask = asRecord(fullTaskValue)
  const full = asRecord(fullTask.result || fullTask)
  const ir = asRecord(full.ir)
  const graph = asRecord(full.graph)
  const graphNodes = asRecord(graph.nodes)
  const compactModules = asRecord(summary.modules)
  const analysisMode = text(args.analysis_mode, 32)
  const files = asArray(args.files).map(asRecord)

  const phenotypes = asArray(patient.phenotypes)
    .map(value => text(value, 64))
    .filter(Boolean)
    .slice(0, 64)

  const candidates = asArray(summary.candidate_variants)
    .map(asRecord)
    .map(candidate => candidateDetail(candidate, graphNodes))
    .slice(0, 10)

  const clinical = Object.entries(asRecord(ir.clinical))
    .map(([label, value]) => ({ label: text(label, 80), value: scalar(value) }))
    .filter(item => item.label && item.value)
    .slice(0, 10)

  const crossvalidation = asRecord(full.crossvalidation)
  const modules = (['medreason', 'bioreason', 'crossvalidation'] as const).map(key =>
    moduleDetail(key, asRecord(compactModules[key]), full)
  )

  const crossModule = modules.find(module => module.key === 'crossvalidation')
  const crossSegregation = crossModule?.sections.find(section => section.title === '共分离 / 裁决摘要')?.body

  const segregation =
    text(
      crossvalidation.segregation ||
        crossvalidation.segregation_status ||
        crossvalidation.verdict ||
        crossvalidation.conclusion
    ) ||
    text(crossSegregation, 420) ||
    '标准化结果未提供明确共分离结论，需结合完整报告与家系验证复核'

  const limitations: string[] = []

  if (phenotypes.length === 0) {
    limitations.push('Pipeline 未返回标准化 HPO 表型，表型—基因匹配强度无法在此页量化。')
  }

  if (candidates.length === 0) {
    limitations.push('标准化结果中没有候选变异；这不等于排除遗传病因。')
  }

  if (analysisMode === 'family' && !text(crossvalidation.segregation || crossvalidation.verdict)) {
    limitations.push('三个家系样本已保持身份映射，但当前结果不能替代独立的共分离验证。')
  }

  for (const module of modules) {
    if (module.statusTone === 'danger' || module.status.toLowerCase() === 'skipped') {
      limitations.push(`${module.label}：${module.status} — 该模块证据缺失，不解释为阴性结果。`)
    }
  }

  limitations.push('Canvas 只展示结构化科研摘要，原始 VCF、完整注释和质量控制指标仍需专业人员复核。')

  return {
    artifacts: asArray(normalized.artifacts)
      .map(asRecord)
      .map(artifact => ({
        filename: filename(artifact.filename),
        key: text(artifact.key, 64) || 'artifact'
      }))
      .slice(0, 32),
    candidates,
    clinical,
    familyEvidence: {
      mapping:
        analysisMode === 'family'
          ? `${files.filter(file => ['proband_vcf', 'father_vcf', 'mother_vcf'].includes(text(file.role))).length}/3 个家系 VCF 已绑定到明确成员`
          : analysisMode === 'single'
            ? `${files.length}/1 个受检样本 VCF 已绑定`
            : '仅病例模式，不包含 VCF',
      segregation: longText(segregation, 420)
    },
    inputs: {
      caseTextLength: text(args.case_text, 50_001).length,
      files: files.map(file => ({
        filename: filename(file.workspace_ref),
        role: text(file.role, 32),
        roleLabel: ROLE_LABELS[text(file.role, 32)] || text(file.role, 32) || '样本'
      })),
      mode: MODE_LABELS[analysisMode] || analysisMode || '未知模式',
      referenceGenome: text(args.reference_genome, 32) || 'auto'
    },
    limitations,
    metrics: {
      candidateCount: candidates.length,
      graphEdgeCount: number(summary.graph_edge_count),
      graphNodeCount: number(summary.graph_node_count),
      phenotypeCount: phenotypes.length
    },
    modules,
    notice: text(normalized.clinical_notice, 500) || '研究用途结果，不构成临床诊断；患者处置需由专业人员复核。',
    patientId: text(patient.patient_id || full.patient_id, 128) || '未提供',
    phenotypes,
    pipelineTaskId: text(normalized.pipeline_task_id || fullTask.task_id, 160),
    schemaVersion: 'gnt-canvas-v1',
    toolCallId
  }
}

function safeJsonForSource(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export function buildGntResultCanvasSource(report: GntCanvasReport): string {
  const data = safeJsonForSource(report)

  return `import {
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Code,
  Divider,
  Grid,
  H1,
  H2,
  Pill,
  Row,
  Stack,
  Stat,
  Table,
  Text,
  useCanvasAction,
  useCanvasState
} from '@hermes/canvas'

const report = ${data}

function toneOf(statusTone) {
  if (statusTone === 'danger') return 'warning'
  return statusTone || 'neutral'
}

function ModuleCard({ module }) {
  return (
    <Card>
      <CardHeader
        trailing={
          <Row gap={6} wrap>
            <Pill size="sm" tone="neutral">{module.index}</Pill>
            <Pill size="sm" tone={toneOf(module.statusTone)}>{module.status}</Pill>
          </Row>
        }
      >
        <Stack gap={2}>
          <Text weight="semibold">{module.label}</Text>
          <Text size="small" tone="tertiary">{module.subtitle}</Text>
        </Stack>
      </CardHeader>
      <CardBody>
        <Stack gap={14}>
          <Text>{module.headline}</Text>

          <Grid columns="repeat(auto-fit, minmax(108px, 1fr))" gap={10}>
            {module.stats.map(stat => (
              <Card key={stat.label} variant="borderless">
                <CardBody>
                  <Stat label={stat.label} value={stat.value} />
                </CardBody>
              </Card>
            ))}
          </Grid>

          {module.highlights.length ? (
            <Row gap={6} wrap>
              {module.highlights.map(item => (
                <Pill key={item} size="sm" tone="info">{item}</Pill>
              ))}
            </Row>
          ) : null}

          <Stack gap={12}>
            {module.sections.map(section => (
              <Callout key={section.title} title={section.title} tone={toneOf(section.tone)}>
                <Stack gap={6}>
                  {section.body ? <Text size="small">{section.body}</Text> : null}
                  {(section.items || []).map(item => (
                    <Text key={item} size="sm">• {item}</Text>
                  ))}
                </Stack>
              </Callout>
            ))}
          </Stack>
        </Stack>
      </CardBody>
    </Card>
  )
}

export default function GntResearchResultCanvas() {
  const act = useCanvasAction()
  const [showCandidates, setShowCandidates] = useCanvasState('show-candidates', true)
  const [moduleFilter, setModuleFilter] = useCanvasState('module-filter', 'all')

  const inputRows = report.inputs.files.map(file => [file.roleLabel, file.filename, '身份已固定'])
  const candidateRows = report.candidates.map(candidate => [
    candidate.gene,
    candidate.label,
    candidate.acmg,
    candidate.inheritance,
    candidate.phenotypeMatch
  ])
  const clinicalRows = report.clinical.map(item => [item.label, item.value])
  const artifactRows = report.artifacts.map(item => [item.key, item.filename])
  const visibleModules =
    moduleFilter === 'all' ? report.modules : report.modules.filter(module => module.key === moduleFilter)

  return (
    <Stack gap={22}>
      <Stack gap={6}>
        <Row align="center" gap={8} wrap>
          <Pill tone="info">GNT 科研分析</Pill>
          <Pill tone="neutral">{report.inputs.mode}</Pill>
          <Pill tone="neutral">{report.inputs.referenceGenome}</Pill>
        </Row>
        <H1>罕见病科研分析结果</H1>
        <Text tone="secondary">
          结构化汇总候选变异、表型、家系映射，以及对 MedReason / BioReason / CrossValidation 的深读摘要；没有返回的证据会明确标记，不进行推断补全。
        </Text>
      </Stack>

      <Grid columns="repeat(auto-fit, minmax(130px, 1fr))" gap={12}>
        <Card><CardBody><Stat label="识别表型" value={report.metrics.phenotypeCount} /></CardBody></Card>
        <Card><CardBody><Stat label="候选变异" tone="info" value={report.metrics.candidateCount} /></CardBody></Card>
        <Card><CardBody><Stat label="图谱节点" value={report.metrics.graphNodeCount} /></CardBody></Card>
        <Card><CardBody><Stat label="图谱关系" value={report.metrics.graphEdgeCount} /></CardBody></Card>
      </Grid>

      <Grid columns="repeat(auto-fit, minmax(280px, 1fr))" gap={14} align="start">
        <Card>
          <CardHeader trailing={<Pill tone="success">请求已固定</Pill>}>输入概况</CardHeader>
          <CardBody>
            <Stack gap={10}>
              <Table
                headers={['项目', '内容']}
                rows={[
                  ['分析模式', report.inputs.mode],
                  ['参考基因组', report.inputs.referenceGenome],
                  ['病例文本', report.inputs.caseTextLength + ' 个字符（原文不重复写入 Canvas）'],
                  ['患者标识', report.patientId]
                ]}
              />
              <Table
                emptyMessage="仅病例模式，无 VCF 输入"
                headers={['样本角色', '文件', '状态']}
                rows={inputRows}
              />
            </Stack>
          </CardBody>
        </Card>

        <Card>
          <CardHeader trailing={<Pill tone={report.phenotypes.length ? 'info' : 'warning'}>{report.phenotypes.length}</Pill>}>
            表型与家系证据
          </CardHeader>
          <CardBody>
            <Stack gap={12}>
              <Row gap={6} wrap>
                {report.phenotypes.length
                  ? report.phenotypes.map(phenotype => <Pill key={phenotype} size="sm" tone="info">{phenotype}</Pill>)
                  : <Text tone="tertiary">未返回标准化 HPO 表型</Text>}
              </Row>
              <Callout title="样本映射" tone="success">{report.familyEvidence.mapping}</Callout>
              <Callout title="共分离结论" tone="neutral">{report.familyEvidence.segregation}</Callout>
            </Stack>
          </CardBody>
        </Card>
      </Grid>

      <Stack gap={10}>
        <Row align="center" gap={10}>
          <H2>候选变异与 ACMG 证据</H2>
          <Button onClick={() => setShowCandidates(value => !value)} variant="ghost">
            {showCandidates ? '收起候选变异' : '展开候选变异'}
          </Button>
        </Row>
        {showCandidates ? (
          <Table
            emptyMessage="标准化结果中没有候选变异"
            headers={['基因', '变异', 'ACMG/临床意义', '遗传模式', '表型匹配']}
            rows={candidateRows}
            striped
          />
        ) : null}
      </Stack>

      <Divider />

      <Stack gap={12}>
        <Stack gap={6}>
          <H2>推理模块深读</H2>
          <Text size="small" tone="secondary">
            按 Pipeline 阶段展开 MedReason、BioReason、CrossValidation。内容仅来自返回字段，失败或跳过会保留为证据缺口。
          </Text>
          <Row gap={8} wrap>
            <Pill active={moduleFilter === 'all'} onClick={() => setModuleFilter('all')} tone="neutral">
              全部模块
            </Pill>
            {report.modules.map(module => (
              <Pill
                key={module.key}
                active={moduleFilter === module.key}
                onClick={() => setModuleFilter(module.key)}
                tone={toneOf(module.statusTone)}
              >
                {module.index} {module.label}
              </Pill>
            ))}
          </Row>
        </Stack>

        <Grid columns={moduleFilter === 'all' ? '1fr' : 'repeat(auto-fit, minmax(320px, 1fr))'} gap={16} align="start">
          {visibleModules.map(module => (
            <ModuleCard key={module.key} module={module} />
          ))}
        </Grid>
      </Stack>

      {clinicalRows.length ? (
        <Card collapsible>
          <CardHeader trailing={<Pill tone="neutral">{clinicalRows.length}</Pill>}>Pipeline 临床字段</CardHeader>
          <CardBody><Table headers={['字段', '值']} rows={clinicalRows} /></CardBody>
        </Card>
      ) : null}

      {artifactRows.length ? (
        <Card collapsible>
          <CardHeader trailing={<Pill tone="neutral">{artifactRows.length}</Pill>}>结果产物</CardHeader>
          <CardBody><Table headers={['类型', '文件']} rows={artifactRows} /></CardBody>
        </Card>
      ) : null}

      <Callout title="证据局限" tone="warning">
        <Stack gap={6}>
          {report.limitations.map((item, index) => <Text key={index} size="sm">• {item}</Text>)}
        </Stack>
      </Callout>

      <Callout title="研究用途声明" tone="info">{report.notice}</Callout>

      <Row align="center" gap={10} wrap>
        <Button
          onClick={() =>
            act({
              type: 'newComposerChat',
              userPrompt:
                '请基于当前 GNT 罕见病科研 Canvas，重点比较 MedReason、BioReason、CrossValidation 的一致与冲突，按“最强证据、最弱证据、尚缺证据、可复现的下一步分析”四部分进行中文解释。不要把研究结果表述为确诊。'
            })
          }
          variant="primary"
        >
          让 GeneT 深入解读
        </Button>
        <Text size="small" tone="tertiary">
          只准备一条新草稿，不会自动发送。任务：<Code>{report.pipelineTaskId || report.toolCallId}</Code>
        </Text>
      </Row>
    </Stack>
  )
}
`
}
