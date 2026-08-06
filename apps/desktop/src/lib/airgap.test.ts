import { describe, expect, it } from 'vitest'

import {
  AIRGAP_MODEL_CATALOG_YAML,
  applyAirgapModelCatalogYaml,
  isBlockedOfficialHermesUrl,
  isNousProviderId
} from './airgap'

describe('isBlockedOfficialHermesUrl', () => {
  it('blocks Nous / Hermes official hosts', () => {
    expect(isBlockedOfficialHermesUrl('https://hermes-agent.nousresearch.com/docs')).toBe(true)
    expect(isBlockedOfficialHermesUrl('https://portal.nousresearch.com/billing')).toBe(true)
    expect(isBlockedOfficialHermesUrl('https://chat.nousresearch.com')).toBe(true)
    expect(isBlockedOfficialHermesUrl('https://inference-api.nousresearch.com/v1')).toBe(true)
    expect(isBlockedOfficialHermesUrl('https://firecrawl-gateway.nousresearch.com')).toBe(true)
    expect(isBlockedOfficialHermesUrl('https://github.com/NousResearch/hermes-agent/releases')).toBe(true)
    expect(
      isBlockedOfficialHermesUrl(
        'https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.sh'
      )
    ).toBe(true)
  })

  it('allows unrelated URLs', () => {
    expect(isBlockedOfficialHermesUrl('https://openrouter.ai/keys')).toBe(false)
    expect(isBlockedOfficialHermesUrl('https://github.com/openai/openai-python')).toBe(false)
    expect(isBlockedOfficialHermesUrl('http://10.49.1.2:9809')).toBe(false)
    expect(isBlockedOfficialHermesUrl('mailto:ops@example.com')).toBe(false)
  })
})

describe('applyAirgapModelCatalogYaml', () => {
  it('seeds an empty config', () => {
    const result = applyAirgapModelCatalogYaml('')

    expect(result.changed).toBe(true)
    expect(result.text).toBe(AIRGAP_MODEL_CATALOG_YAML)
  })

  it('forces enabled false and excludes nous', () => {
    const result = applyAirgapModelCatalogYaml('model_catalog:\n  enabled: true\n  ttl_hours: 24\n')

    expect(result.changed).toBe(true)
    expect(result.text).toContain('enabled: false')
    expect(result.text).toContain('- nous')
  })

  it('is idempotent when already air-gapped', () => {
    const first = applyAirgapModelCatalogYaml('')
    const second = applyAirgapModelCatalogYaml(first.text)

    expect(second.changed).toBe(false)
  })
})

describe('isNousProviderId', () => {
  it('matches nous case-insensitively', () => {
    expect(isNousProviderId('nous')).toBe(true)
    expect(isNousProviderId('NOUS')).toBe(true)
    expect(isNousProviderId('openai')).toBe(false)
  })
})
