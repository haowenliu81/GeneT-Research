import { afterEach, describe, expect, it } from 'vitest'

import {
  filterModelProvidersForDistribution,
  filterOAuthProvidersForDistribution,
  filterProviderKeyGroupsForDistribution,
  isLocalOrCustomModelProvider
} from './distribution'

function setBiomedical(on: boolean) {
  Object.assign((window as Window & { hermesDesktop?: Record<string, unknown> }), {
    hermesDesktop: { isBiomedicalDistribution: on }
  })
}

afterEach(() => {
  Reflect.deleteProperty(window as object, 'hermesDesktop')
})

describe('isLocalOrCustomModelProvider', () => {
  it('keeps custom/local/moa and user-defined rows', () => {
    expect(isLocalOrCustomModelProvider({ slug: 'custom' })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'local' })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'moa' })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'custom:lab' })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'openrouter', is_user_defined: true })).toBe(true)
    expect(isLocalOrCustomModelProvider({ slug: 'openrouter' })).toBe(false)
    expect(isLocalOrCustomModelProvider({ slug: 'anthropic' })).toBe(false)
  })
})

describe('filterModelProvidersForDistribution', () => {
  it('is a pass-through even when biomedical', () => {
    setBiomedical(true)
    const rows = [{ slug: 'openrouter' }, { slug: 'custom' }, { slug: 'anthropic' }]
    expect(filterModelProvidersForDistribution(rows)).toEqual(rows)
  })
})

describe('filterOAuthProvidersForDistribution', () => {
  it('is a pass-through even when biomedical', () => {
    setBiomedical(true)
    const rows = [{ id: 'nous' }, { id: 'anthropic' }]
    expect(filterOAuthProvidersForDistribution(rows)).toEqual(rows)
  })
})

describe('filterProviderKeyGroupsForDistribution', () => {
  it('is a pass-through even when biomedical', () => {
    setBiomedical(true)
    const rows = [{ name: 'OpenRouter' }]
    expect(filterProviderKeyGroupsForDistribution(rows)).toEqual(rows)
  })
})
