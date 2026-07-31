import { atom } from 'nanostores'

import { type GntAnalysisMode, type GntComposerSettings, type GntReferenceGenome } from '@/lib/gnt-pipeline'
import { Codecs, persistentAtom } from '@/lib/persisted'

const sanitizeSettings = (value: unknown): GntComposerSettings => {
  const candidate = value && typeof value === 'object' ? (value as Partial<GntComposerSettings>) : {}

  const analysisMode: GntAnalysisMode = ['phenotype_only', 'single', 'family'].includes(candidate.analysisMode ?? '')
    ? (candidate.analysisMode as GntAnalysisMode)
    : 'single'

  const referenceGenome: GntReferenceGenome = ['auto', 'GRCh37', 'GRCh38'].includes(candidate.referenceGenome ?? '')
    ? (candidate.referenceGenome as GntReferenceGenome)
    : 'auto'

  return { enabled: candidate.enabled === true, analysisMode, referenceGenome }
}

export const $gntComposerSettings = persistentAtom<GntComposerSettings>(
  'hermes.desktop.gntPipeline.composer.v1',
  { enabled: false, analysisMode: 'single', referenceGenome: 'auto' },
  Codecs.json(sanitizeSettings)
)

export const $gntPluginStatus = atom<'checking' | 'ready' | 'unavailable'>('checking')

export function updateGntComposerSettings(update: Partial<GntComposerSettings>) {
  $gntComposerSettings.set({ ...$gntComposerSettings.get(), ...update })
}
