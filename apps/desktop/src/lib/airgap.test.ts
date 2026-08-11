import { describe, expect, it } from 'vitest'

import {
  applyAirgapModelCatalogYaml,
  isBlockedOfficialHermesUrl,
  isNousProviderId
} from './airgap'

describe('isBlockedOfficialHermesUrl', () => {
  it('never blocks URLs (GeneT branding-only)', () => {
    expect(isBlockedOfficialHermesUrl('https://hermes-agent.nousresearch.com/docs')).toBe(false)
    expect(isBlockedOfficialHermesUrl('https://portal.nousresearch.com/billing')).toBe(false)
    expect(isBlockedOfficialHermesUrl('https://github.com/NousResearch/hermes-agent/releases')).toBe(false)
    expect(isBlockedOfficialHermesUrl('https://openrouter.ai/keys')).toBe(false)
  })
})

describe('applyAirgapModelCatalogYaml', () => {
  it('does not rewrite config.yaml', () => {
    const source = 'model_catalog:\n  enabled: true\n'
    const result = applyAirgapModelCatalogYaml(source)

    expect(result.changed).toBe(false)
    expect(result.text).toContain('enabled: true')
  })
})

describe('isNousProviderId', () => {
  it('matches nous case-insensitively', () => {
    expect(isNousProviderId('nous')).toBe(true)
    expect(isNousProviderId('NOUS')).toBe(true)
    expect(isNousProviderId('openai')).toBe(false)
  })
})
