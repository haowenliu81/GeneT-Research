import { describe, expect, it } from 'vitest'

import { isAbortError } from './notifications'

describe('isAbortError', () => {
  it('treats AbortError and aborted-signal messages as cancelled', () => {
    expect(isAbortError(new DOMException('The operation was aborted.', 'AbortError'))).toBe(true)
    expect(isAbortError(Object.assign(new Error('signal is aborted without reason'), { name: 'AbortError' }))).toBe(
      true
    )
    expect(isAbortError(new Error('signal is aborted without reason'))).toBe(true)
  })

  it('does not treat timeouts as cancelled', () => {
    expect(isAbortError(new DOMException('Request timed out after 60000ms', 'TimeoutError'))).toBe(false)
    expect(isAbortError(new Error('Request timed out after 60000ms'))).toBe(false)
  })

  it('ignores unrelated errors', () => {
    expect(isAbortError(new Error('API key loading failed'))).toBe(false)
    expect(isAbortError(null)).toBe(false)
  })
})
