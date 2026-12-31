import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Vuelve a cargar el módulo, como cuando el celular cierra la app y se abre de nuevo. */
async function openApp() {
  vi.resetModules()
  return (await import('./useDraftOrder')).useDraftOrder
}

const customer = { name: 'Luis', lastname: 'Vera', phone: '', notes: '' }
const line = {
  key: 'tamal', dishId: 'tamal', dishName: 'Tamal', unitPrice: 3000, quantity: 2, sides: [], extra: null,
}

describe('useDraftOrder al reabrir la app', () => {
  beforeEach(() => localStorage.clear())

  it.each(['sending', 'unconfirmed'] as const)('recupera un pedido %s con la misma clave y sin confirmar', async (delivery) => {
    const before = await openApp()
    before.getState().update({ customer, lines: [line], channel: 'WHATSAPP', paymentMethod: 'EFECTIVO', delivery })
    const after = await openApp()
    expect(after.getState()).toMatchObject({
      idempotencyKey: before.getState().idempotencyKey, customer, lines: [line], channel: 'WHATSAPP',
      paymentMethod: 'EFECTIVO', delivery: 'unconfirmed',
    })
  })

  // Dos ventanas con la misma clave harían que el pedido de una tape al de la otra.
  it('un pedido que todavía no se envió no se guarda en el celular', async () => {
    const before = await openApp()
    before.getState().update({ customer, lines: [line] })
    const after = await openApp()
    expect(after.getState().customer.name).toBe('')
    expect(after.getState().idempotencyKey).not.toBe(before.getState().idempotencyKey)
    expect(JSON.stringify({ ...localStorage })).not.toContain('Luis')
  })

  it('al terminar no queda nada del pedido', async () => {
    const before = await openApp()
    before.getState().update({ customer, lines: [line], delivery: 'unconfirmed' })
    before.getState().reset()
    expect(JSON.stringify({ ...localStorage })).not.toContain('Luis')
    expect((await openApp()).getState().delivery).toBe('editing')
  })
})
