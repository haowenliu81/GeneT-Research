import { isBlockedOfficialHermesUrl, isNousProviderId } from './airgap'

/** Packaged GeneT biomedical distribution — Nous/Hermes official surfaces disabled. */
export function isBiomedicalDistribution(): boolean {
  return Boolean(typeof window !== 'undefined' && window.hermesDesktop?.isBiomedicalDistribution)
}

/**
 * Settings → Providers → Accounts OAuth list.
 * Pass-through: settings UI is restored; About / air-gap URL blocks stay separate.
 */
export function filterOAuthProvidersForDistribution<T extends { id: string }>(providers: T[]): T[] {
  return providers
}

/** Settings → Providers → API Keys grouping. */
export function filterProviderKeyGroupsForDistribution<T extends { name: string }>(groups: T[]): T[] {
  return groups
}

/** True when a model-options provider slug is local / custom (or user-defined). */
export function isLocalOrCustomModelProvider(provider: {
  is_user_defined?: boolean
  slug?: string
}): boolean {
  const slug = (provider.slug ?? '').trim().toLowerCase()
  if (!slug) {
    return false
  }

  if (provider.is_user_defined) {
    return true
  }

  return slug === 'custom' || slug === 'local' || slug === 'moa' || slug.startsWith('custom:')
}

/**
 * Model / MoA / fallback / picker provider list.
 * Pass-through so Settings / model pickers match a full restored catalog.
 */
export function filterModelProvidersForDistribution<T extends { is_user_defined?: boolean; slug: string }>(
  providers: T[]
): T[] {
  return providers
}

export function assertNousOAuthAllowed(providerId: string): void {
  if (isBiomedicalDistribution() && isNousProviderId(providerId)) {
    throw new Error('Nous Portal sign-in is disabled in GeneT Research.')
  }
}

export function canOpenExternalHref(href: string): boolean {
  if (!isBiomedicalDistribution()) {
    return true
  }

  return !isBlockedOfficialHermesUrl(href)
}

export { isBlockedOfficialHermesUrl, isNousProviderId }
