import { describe, expect, it } from 'vitest'

import {
  GENET_SETTINGS,
  isGatewayModeEnabled,
  isKeysSettingsAllowlisted
} from './genet-settings'

describe('GENET_SETTINGS surface', () => {
  it('shows the default tool credential catalog', () => {
    expect(GENET_SETTINGS.showToolCredentialCatalog).toBe(true)
  })

  it('does not restrict Keys → Settings when allowlist is null', () => {
    expect(GENET_SETTINGS.keysSettingsAllowlist).toBeNull()
    expect(isKeysSettingsAllowlisted('GNT_PIPELINE_URL')).toBe(true)
    expect(isKeysSettingsAllowlisted('SUDO_PASSWORD')).toBe(true)
    expect(isKeysSettingsAllowlisted('HERMES_PREFILL_MESSAGES_FILE')).toBe(true)
  })

  it('shows the Appearance pet module', () => {
    expect(GENET_SETTINGS.showAppearancePet).toBe(true)
  })

  it('enables local, remote, and cloud gateway modes', () => {
    expect(isGatewayModeEnabled('local')).toBe(true)
    expect(isGatewayModeEnabled('remote')).toBe(true)
    expect(isGatewayModeEnabled('cloud')).toBe(true)
  })
})
