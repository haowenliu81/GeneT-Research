/**
 * GeneT biomedical air-gap helpers shared by the Electron main process and
 * the renderer. Keep this module dependency-free so both bundles can import it.
 */

const BLOCKED_HOST_SUFFIXES = [
  'nousresearch.com',
  'hermes-agent.nousresearch.com',
  'portal.nousresearch.com',
  'chat.nousresearch.com',
  'inference-api.nousresearch.com',
  'setup.hermes-agent.nousresearch.com'
] as const

const BLOCKED_GITHUB_PATH_PREFIXES = ['/nousresearch/hermes-agent'] as const

export const AIRGAP_MODEL_CATALOG_YAML = [
  'model_catalog:',
  '  enabled: false',
  '  excluded_providers:',
  '    - nous',
  ''
].join('\n')

function hostnameOf(value: string): string | null {
  try {
    return new URL(value).hostname.replace(/\.$/, '').toLowerCase()
  } catch {
    return null
  }
}

function hostMatchesSuffix(hostname: string, suffix: string): boolean {
  return hostname === suffix || hostname.endsWith(`.${suffix}`)
}

/** True when a URL targets Nous / official Hermes sites that GeneT must not open. */
export function isBlockedOfficialHermesUrl(rawUrl: string): boolean {
  const raw = String(rawUrl || '').trim()

  if (!raw) {
    return false
  }

  let parsed: URL

  try {
    parsed = new URL(raw)
  } catch {
    return false
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return false
  }

  const hostname = parsed.hostname.replace(/\.$/, '').toLowerCase()

  if (BLOCKED_HOST_SUFFIXES.some(suffix => hostMatchesSuffix(hostname, suffix))) {
    return true
  }

  if (hostname === 'github.com' || hostname === 'www.github.com' || hostname === 'raw.githubusercontent.com') {
    const path = `${parsed.pathname}${parsed.search}`.toLowerCase()

    return BLOCKED_GITHUB_PATH_PREFIXES.some(prefix => path.startsWith(prefix) || path.includes(`${prefix}/`))
  }

  return false
}

/** Strip / replace a top-level `model_catalog:` YAML mapping with the air-gap block. */
export function applyAirgapModelCatalogYaml(existing: string): { changed: boolean; text: string } {
  const source = existing.replace(/\r\n/g, '\n')
  const hasEnabledFalse = /^model_catalog:\n(?:[ \t]+.*\n)*?[ \t]+enabled:\s*false\b/m.test(source)
  const hasNousExcluded =
    /^model_catalog:\n(?:[ \t]+.*\n)*?[ \t]+excluded_providers:\n(?:[ \t]+.*\n)*?[ \t]+-\s*nous\b/m.test(source)

  if (hasEnabledFalse && hasNousExcluded) {
    return { changed: false, text: source.endsWith('\n') || !source ? source || AIRGAP_MODEL_CATALOG_YAML : `${source}\n` }
  }

  const without = source.replace(/^model_catalog:(?:\n(?:[ \t]+.*|\s*))*/m, '').replace(/\n{3,}/g, '\n\n')
  const next = `${without.trimEnd()}${without.trim() ? '\n\n' : ''}${AIRGAP_MODEL_CATALOG_YAML}`

  return {
    changed: true,
    text: next.endsWith('\n') ? next : `${next}\n`
  }
}

export function isNousProviderId(value: unknown): boolean {
  return String(value || '')
    .trim()
    .toLowerCase() === 'nous'
}
