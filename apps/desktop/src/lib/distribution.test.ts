import { describe, expect, it } from 'vitest'

import {
  assertNousOAuthAllowed,
  canOpenExternalHref,
  filterModelProvidersForDistribution,
  filterOAuthProvidersForDistribution,
  filterProviderKeyGroupsForDistribution,
  isBiomedicalDistribution,
  isLocalOrCustomModelProvider
} from './distribution'

describe('isBiomedicalDistribution', () => {
  it('is always false (GeneT branding-only)', () => {
    expect(isBiomedicalDistribution()).toBe(false)
  })
})

describe('isLocalOrCustomModelProvider', () => {
  it('keeps custom/local/moa and user-defined rows', () => {
    expect(isLocalOrCustomModelProvider({ slug: 'custom' })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'local' })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'moa' })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'custom:lab' })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'openrouter', is_user_defined: true })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'openrouter' })).toBe(false)
  })
})

describe('distribution filters', () => {
  it('pass through provider lists', () => {
    const rows = [{ slug: 'openrouter' }, { slug: 'custom' }]
    expect(filterModelProvidersForDistribution(rows)).toEqual(rows)
    expect(filterOAuthProvidersForDistribution([{ id: 'nous' }])).toEqual([{ id: 'nous' }])
    expect(filterProviderKeyGroupsForDistribution([{ name: 'OpenRouter' }])).toEqual([{ name: 'OpenRouter' }])
  })
})

describe('Nous / external links', () => {
  it('allows Nous OAuth and external hrefs', () => {
    expect(() => assertNousOAuthAllowed('nous')).not.toThrow()
    expect(canOpenExternalHref('https://portal.nousresearch.com')).toBe(true)
  })
})
