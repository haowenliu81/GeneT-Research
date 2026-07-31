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

export interface GntCanvasModule {
  detail: string
  label: string
  status: string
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

const MODULE_LABELS: Record<string, string> = {
  bioreason: 'BioReason 生物学推理',
  crossvalidation: '交叉验证',
  medreason: 'MedReason 医学推理'
}

const asRecord = (value: unknown): JsonRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : {}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

function text(value: unknown, limit = 240): string {
  const normalized = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim()

  return normalized.slice(0, limit)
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

function moduleDetail(key: string, compact: JsonRecord, full: JsonRecord): GntCanvasModule {
  const fullModule = asRecord(full[key])

  const details = [
    text(compact.mode || fullModule.mode, 64),
    number(compact.variant_count || fullModule.variant_count)
      ? `${number(compact.variant_count || fullModule.variant_count)} 个变异`
      : '',
    number(compact.gene_count || fullModule.gene_count)
      ? `${number(compact.gene_count || fullModule.gene_count)} 个基因`
      : ''
  ].filter(Boolean)

  return {
    detail: details.join(' · ') || '未返回量化摘要',
    label: MODULE_LABELS[key] || key,
    status: text(compact.status || fullModule.status, 64) || '未提供'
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

  const segregation =
    text(
      crossvalidation.segregation ||
        crossvalidation.segregation_status ||
        crossvalidation.verdict ||
        crossvalidation.conclusion
    ) || '标准化结果未提供明确共分离结论，需结合完整报告与家系验证复核'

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
      segregation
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
    modules: ['medreason', 'bioreason', 'crossvalidation'].map(key =>
      moduleDetail(key, asRecord(compactModules[key]), full)
    ),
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

export default function GntResearchResultCanvas() {
  const act = useCanvasAction()
  const [showCandidates, setShowCandidates] = useCanvasState('show-candidates', true)

  const inputRows = report.inputs.files.map(file => [file.roleLabel, file.filename, '身份已固定'])
  const candidateRows = report.candidates.map(candidate => [
    candidate.gene,
    candidate.label,
    candidate.acmg,
    candidate.inheritance,
    candidate.phenotypeMatch
  ])
  const moduleRows = report.modules.map(module => [module.label, module.status, module.detail])
  const clinicalRows = report.clinical.map(item => [item.label, item.value])
  const artifactRows = report.artifacts.map(item => [item.key, item.filename])

  return (
    <Stack gap={20}>
      <Stack gap={6}>
        <Row align="center" gap={8} wrap>
          <Pill tone="info">GNT 科研分析</Pill>
          <Pill tone="neutral">{report.inputs.mode}</Pill>
          <Pill tone="neutral">{report.inputs.referenceGenome}</Pill>
        </Row>
        <H1>罕见病科研分析结果</H1>
        <Text tone="secondary">
          结构化汇总候选变异、表型、家系身份映射和推理模块；没有返回的证据会明确标记，不进行推断补全。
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

      <Card collapsible defaultOpen>
        <CardHeader trailing={<Pill tone="neutral">{report.modules.length}</Pill>}>推理模块</CardHeader>
        <CardBody>
          <Table headers={['模块', '状态', '摘要']} rows={moduleRows} />
        </CardBody>
      </Card>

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
                '请基于当前 GNT 罕见病科研 Canvas，按“最强证据、最弱证据、尚缺证据、可复现的下一步分析”四部分进行中文解释。不要把研究结果表述为确诊。'
            })
          }
          variant="primary"
        >
          让 Hermes 深入解读
        </Button>
        <Text size="sm" tone="tertiary">
          只准备一条新草稿，不会自动发送。任务：<Code>{report.pipelineTaskId || report.toolCallId}</Code>
        </Text>
      </Row>
    </Stack>
  )
}
`
}
