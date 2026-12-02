import { describe, expect, it } from 'vitest'
import { normalizeArgentineMobilePhone } from './phone'
describe('normalizeArgentineMobilePhone', () => {
  it.each([['388 555 1234', '+5493885551234'], ['+54 9 388 555 1234', '+5493885551234'], ['0388-555-1234', '+5493885551234']])('normaliza %s', (input, expected) => expect(normalizeArgentineMobilePhone(input)).toBe(expected))
  it.each(['', '123', '5412345'])('rechaza %s', (input) => expect(normalizeArgentineMobilePhone(input)).toBeNull())
})
