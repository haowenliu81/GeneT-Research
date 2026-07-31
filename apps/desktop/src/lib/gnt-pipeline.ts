export type GntAnalysisMode = 'phenotype_only' | 'single' | 'family'
export type GntFileRole = 'vcf' | 'proband_vcf' | 'father_vcf' | 'mother_vcf'
export type GntReferenceGenome = 'auto' | 'GRCh37' | 'GRCh38'

export interface GntPipelineSubmitContext {
  analysisMode: GntAnalysisMode
  referenceGenome: GntReferenceGenome
}

export interface GntComposerSettings extends GntPipelineSubmitContext {
  enabled: boolean
}

export interface GntAttachmentLike {
  kind: string
  label: string
  refText?: string
  gntRole?: GntFileRole
}

export const GNT_ROLE_ORDER: readonly GntFileRole[] = ['vcf', 'proband_vcf', 'father_vcf', 'mother_vcf']

export const GNT_ROLES_BY_MODE: Record<GntAnalysisMode, readonly GntFileRole[]> = {
  phenotype_only: [],
  single: ['vcf'],
  family: ['proband_vcf', 'father_vcf', 'mother_vcf']
}

export const isVcfAttachment = (attachment: Pick<GntAttachmentLike, 'kind' | 'label'>): boolean =>
  attachment.kind === 'file' && /\.vcf(?:\.gz)?$/i.test(attachment.label.trim())

/** Assign missing roles predictably while preserving the user's valid choices. */
export function reconcileGntRoles<T extends GntAttachmentLike>(attachments: readonly T[], mode: GntAnalysisMode): T[] {
  const required = GNT_ROLES_BY_MODE[mode]
  const claimed = new Set<GntFileRole>()

  return attachments.map(attachment => {
    if (!isVcfAttachment(attachment) || required.length === 0) {
      return attachment.gntRole ? { ...attachment, gntRole: undefined } : attachment
    }

    if (attachment.gntRole && required.includes(attachment.gntRole) && !claimed.has(attachment.gntRole)) {
      claimed.add(attachment.gntRole)

      return attachment
    }

    const role = required.find(candidate => !claimed.has(candidate))

    if (role) {
      claimed.add(role)

      return { ...attachment, gntRole: role }
    }

    return attachment.gntRole ? { ...attachment, gntRole: undefined } : attachment
  })
}

export type GntSubmissionValidation =
  | { context: GntPipelineSubmitContext; error?: never }
  | { context?: never; error: string }

export function validateGntSubmission(
  caseText: string,
  attachments: readonly GntAttachmentLike[],
  settings: GntComposerSettings
): GntSubmissionValidation {
  if (!caseText.trim()) {
    return { error: '请先输入病例表型、病史或家系信息。' }
  }

  const vcfFiles = attachments.filter(isVcfAttachment)
  const expectedRoles = GNT_ROLES_BY_MODE[settings.analysisMode]

  if (settings.analysisMode === 'phenotype_only') {
    return { context: { analysisMode: settings.analysisMode, referenceGenome: settings.referenceGenome } }
  }

  if (vcfFiles.length !== expectedRoles.length) {
    return {
      error:
        settings.analysisMode === 'single'
          ? '单样本模式需要上传 1 个 .vcf 或 .vcf.gz 文件。'
          : '家系模式需要上传先证者、父亲、母亲共 3 个 VCF 文件。'
    }
  }

  const roles = vcfFiles.map(file => file.gntRole)
  const complete = expectedRoles.every(role => roles.filter(candidate => candidate === role).length === 1)

  if (!complete) {
    return { error: '请为每个 VCF 指定唯一的样本角色。' }
  }

  return { context: { analysisMode: settings.analysisMode, referenceGenome: settings.referenceGenome } }
}

/**
 * Build the skill-primary Agent instruction after Hermes has staged
 * attachments and rewritten them to workspace-relative @file references.
 * The user's visible chat bubble remains only `caseText`.
 *
 * Primary product path is the GeneT skill (`/genet`). The
 * HERMES_GNT_PIPELINE_REQUEST envelope remains an internal transport so the
 * gateway can start the Plugin deterministically before the first LLM turn
 * (and before large VCFs enter model context).
 */
export function buildGntAgentPrompt(
  caseText: string,
  attachments: readonly GntAttachmentLike[],
  context: GntPipelineSubmitContext
): string {
  const expectedRoles = GNT_ROLES_BY_MODE[context.analysisMode]

  const files = attachments
    .filter(attachment => attachment.gntRole && expectedRoles.includes(attachment.gntRole))
    .map(attachment => {
      if (!attachment.refText) {
        throw new Error(`VCF 文件 ${attachment.label} 尚未同步到 Hermes 会话工作区。`)
      }

      return {
        role: attachment.gntRole as GntFileRole,
        workspace_ref: attachment.refText
      }
    })
    .sort((left, right) => GNT_ROLE_ORDER.indexOf(left.role) - GNT_ROLE_ORDER.indexOf(right.role))

  if (files.length !== expectedRoles.length) {
    throw new Error('VCF 文件角色与所选诊断模式不一致。')
  }

  const request = {
    case_text: caseText.trim(),
    analysis_mode: context.analysisMode,
    files,
    reference_genome: context.referenceGenome
  }

  return [
    '<HERMES_GNT_PIPELINE_REQUEST schema="request-v1" skill="GeneT">',
    'Primary interface: GeneT skill (/genet).',
    'Follow the GeneT skill. Call gnt_pipeline_diagnose exactly once using the following JSON object as its arguments.',
    'Do not rewrite file paths, infer different file roles, or construct the upstream HTTP request yourself.',
    JSON.stringify(request),
    'After the tool returns, explain the findings, evidence limitations, and concrete follow-up research steps per the skill (at most 6 Chinese bullets).',
    'Never present a research result as a confirmed clinical diagnosis.',
    '</HERMES_GNT_PIPELINE_REQUEST>'
  ].join('\n')
}
