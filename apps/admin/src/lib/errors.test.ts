// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { errorMessage, isServerRejection } from './errors'

describe('errorMessage', () => {
  it('muestra el mensaje de la base cuando es un rechazo de negocio', () => {
    expect(errorMessage({ code: '55006', message: 'El pedido ya lo tomó otra persona' }, 'Falló'))
      .toBe('El pedido ya lo tomó otra persona')
  })

  it('no muestra el detalle interno de otros errores', () => {
    expect(errorMessage({ code: '23505', message: 'duplicate key value' }, 'Falló')).toBe('Falló')
  })

  it.each(['TypeError: Failed to fetch', 'TypeError: Load failed', 'NetworkError when attempting to fetch resource.'])(
    'distingue la falta de conexión en cada navegador: %s', (message) => {
      expect(errorMessage({ code: '', message }, 'Falló')).toMatch(/Sin conexión/)
    })

  it.each([null, undefined, 'texto'])('usa el mensaje por defecto con %s', (error) => {
    expect(errorMessage(error, 'Falló')).toBe('Falló')
  })
})

describe('isServerRejection', () => {
  it.each(['22023', '42501', 'P0002', 'PGRST301'])('con código %s la base no guardó nada', (code) => {
    expect(isServerRejection({ code, message: 'x' })).toBe(true)
  })

  it.each([{ code: '', message: 'Failed to fetch' }, { message: 'Bad Gateway' }, { code: '20', message: 'AbortError' }, null])(
    'sin un código de la base no se sabe si guardó: %j', (error) => {
      expect(isServerRejection(error)).toBe(false)
    })
})
