import { describe, expect, it } from 'vitest'

import {
  GENET_SETTINGS,
  isGatewayModeEnabled,
  isKeysSettingsAllowlisted
} from './genet-settings'

describe('GENET_SETTINGS surface', () => {
  it('keeps Tools nav but hides the default tool credential catalog', () => {
    expect(GENET_SETTINGS.showToolCredentialCatalog).toBe(false)
  })

  it('allowlists only GNT_PIPELINE_URL under Keys → Settings', () => {
    expect(isKeysSettingsAllowlisted('GNT_PIPELINE_URL')).toBe(true)
    expect(isKeysSettingsAllowlisted('SUDO_PASSWORD')).toBe(false)
    expect(isKeysSettingsAllowlisted('HERMES_PREFILL_MESSAGES_FILE')).toBe(false)
  })

  it('hides the Appearance pet module', () => {
    expect(GENET_SETTINGS.showAppearancePet).toBe(false)
  })

  it('only enables the local gateway mode', () => {
    expect(isGatewayModeEnabled('local')).toBe(true)
    expect(isGatewayModeEnabled('remote')).toBe(false)
    expect(isGatewayModeEnabled('cloud')).toBe(false)
  })
})
