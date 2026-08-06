import { isBlockedOfficialHermesUrl, isNousProviderId } from './airgap'

/** Packaged GeneT biomedical distribution — Nous/Hermes official surfaces disabled. */
export function isBiomedicalDistribution(): boolean {
  return Boolean(typeof window !== 'undefined' && window.hermesDesktop?.isBiomedicalDistribution)
}

export function filterOAuthProvidersForDistribution<T extends { id: string }>(providers: T[]): T[] {
  if (!isBiomedicalDistribution()) {
    return providers
  }

  return providers.filter(provider => !isNousProviderId(provider.id))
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
