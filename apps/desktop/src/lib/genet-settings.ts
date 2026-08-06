/**
 * GeneT Research settings surface toggles.
 *
 * Keep feature code paths and nav entries; flip these flags when re-enabling
 * UI that was deliberately stripped for the current product cut.
 */
export const GENET_SETTINGS = {
  /**
   * Tools & Keys → Tools: keep the sidebar entry, but hide the default tool
   * credential catalog (Firecrawl, Exa, TTS keys, Tool Gateway, …).
   */
  showToolCredentialCatalog: false,

  /**
   * Tools & Keys → Settings: only surface these env keys. Everything else in
   * `setting` / non-channel `messaging` stays hidden.
   */
  keysSettingsAllowlist: ['GNT_PIPELINE_URL'] as const,

  /** Appearance → Pet / petdex module. */
  showAppearancePet: false,

  /**
   * Gateway connection modes offered in Settings → Gateway.
   * Remote / Hermes Cloud stay in code for future work but are not selectable.
   */
  gatewayModes: ['local'] as const
} as const

export type GenetGatewayMode = (typeof GENET_SETTINGS.gatewayModes)[number]

export function isKeysSettingsAllowlisted(key: string): boolean {
  return (GENET_SETTINGS.keysSettingsAllowlist as readonly string[]).includes(key)
}

export function isGatewayModeEnabled(mode: string): boolean {
  return (GENET_SETTINGS.gatewayModes as readonly string[]).includes(mode)
}
