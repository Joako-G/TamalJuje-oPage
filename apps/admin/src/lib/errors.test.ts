// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { errorMessage } from './errors'

describe('errorMessage', () => {
  it('muestra el mensaje de la base cuando es un rechazo de negocio', () => {
    expect(errorMessage({ code: '55006', message: 'El pedido ya lo tomó otra persona' }, 'Falló'))
      .toBe('El pedido ya lo tomó otra persona')
  })

  it('no muestra el detalle interno de otros errores', () => {
    expect(errorMessage({ code: '23505', message: 'duplicate key value' }, 'Falló')).toBe('Falló')
  })

  it('distingue la falta de conexión', () => {
    expect(errorMessage({ code: '', message: 'TypeError: Failed to fetch' }, 'Falló')).toMatch(/Sin conexión/)
  })

  it.each([null, undefined, 'texto'])('usa el mensaje por defecto con %s', (error) => {
    expect(errorMessage(error, 'Falló')).toBe('Falló')
  })
})
