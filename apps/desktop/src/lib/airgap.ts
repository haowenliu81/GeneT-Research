/**
 * Legacy GeneT air-gap helpers.
 *
 * GeneT Research is branding-only (icon + product name). These helpers are
 * intentionally no-ops so Hermes original files, providers, and network flows
 * remain unchanged.
 */

export const AIRGAP_MODEL_CATALOG_YAML = ''

/** Always false — official Hermes / Nous URLs are not blocked. */
export function isBlockedOfficialHermesUrl(_rawUrl: string): boolean {
  return false
}

/** No-op — do not rewrite config.yaml model_catalog for air-gap. */
export function applyAirgapModelCatalogYaml(existing: string): { changed: boolean; text: string } {
  const source = existing.replace(/\r\n/g, '\n')

  return {
    changed: false,
    text: source.endsWith('\n') || !source ? source : `${source}\n`
  }
}

export function isNousProviderId(value: unknown): boolean {
  return (
    String(value || '')
      .trim()
      .toLowerCase() === 'nous'
  )
}
