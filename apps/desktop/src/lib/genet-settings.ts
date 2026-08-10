/**
 * GeneT Research settings surface toggles.
 *
 * Feature code paths stay in place; flip these when trimming the product UI.
 * About / Danger zone branding is independent of these flags.
 */
export const GENET_SETTINGS = {
  /**
   * Tools & Keys → Tools: show the default tool credential catalog
   * (Firecrawl, Exa, TTS keys, Tool Gateway, …).
   */
  showToolCredentialCatalog: true,

  /**
   * Tools & Keys → Settings allowlist.
   * `null` = show every non-channel setting/messaging env key.
   * A string list restricts the page to those keys only.
   */
  keysSettingsAllowlist: null as null | readonly string[],

  /** Appearance → Pet / petdex module. */
  showAppearancePet: true,

  /** Gateway connection modes offered in Settings → Gateway. */
  gatewayModes: ['local', 'remote', 'cloud'] as const
} as const

export type GenetGatewayMode = (typeof GENET_SETTINGS.gatewayModes)[number]

export function isKeysSettingsAllowlisted(key: string): boolean {
  const allowlist = GENET_SETTINGS.keysSettingsAllowlist

  if (allowlist == null) {
    return true
  }

  return (allowlist as readonly string[]).includes(key)
}

export function isGatewayModeEnabled(mode: string): boolean {
  return (GENET_SETTINGS.gatewayModes as readonly string[]).includes(mode)
}
