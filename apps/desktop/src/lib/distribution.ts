/** GeneT packaging flag — always off so Hermes feature surfaces stay original. */
export function isBiomedicalDistribution(): boolean {
  return false
}

/** Pass-through. */
export function filterOAuthProvidersForDistribution<T extends { id: string }>(providers: T[]): T[] {
  return providers
}

/** Pass-through. */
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

/** Pass-through. */
export function filterModelProvidersForDistribution<T extends { is_user_defined?: boolean; slug: string }>(
  providers: T[]
): T[] {
  return providers
}

export function assertNousOAuthAllowed(_providerId: string): void {
  // GeneT does not block Nous OAuth.
}

export function canOpenExternalHref(_href: string): boolean {
  return true
}

export { isBlockedOfficialHermesUrl, isNousProviderId } from './airgap'
