// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { formatOrderTime, localDate, utcTimestamp } from './format'

describe('fechas del local', () => {
  it('usa el día de Jujuy aunque en UTC ya sea el siguiente', () => {
    expect(localDate(new Date('2026-12-31T01:30:00Z'))).toBe('2026-12-30')
  })

  it('muestra solo la hora si el pedido es de hoy', () => {
    expect(formatOrderTime('2026-12-30T15:05:00Z', new Date('2026-12-30T20:00:00Z'))).toBe('12:05')
  })

  it('lee como UTC la fecha que la base manda sin zona', () => {
    expect(utcTimestamp('2026-12-31T00:41:02.5')).toBe('2026-12-31T00:41:02.5Z')
    expect(utcTimestamp('2026-12-31T00:41:02+00:00')).toBe('2026-12-31T00:41:02+00:00')
    expect(utcTimestamp('2026-12-31T00:41:02Z')).toBe('2026-12-31T00:41:02Z')
  })

  it('agrega el día si el pedido es de otra fecha', () => {
    expect(formatOrderTime('2026-12-29T15:05:00Z', new Date('2026-12-30T20:00:00Z'))).toMatch(/29.*12.*12:05/)
  })
})
