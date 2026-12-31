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

  it('otra ventana no borra el pedido sin confirmar', async () => {
    const other = await openApp()
    const sender = await openApp()
    sender.getState().update({ customer, lines: [line], delivery: 'unconfirmed' })
    other.getState().update({ customer: { ...customer, name: 'Ana' } })
    other.getState().reset()
    expect((await openApp()).getState().idempotencyKey).toBe(sender.getState().idempotencyKey)
  })

  it('otra ventana que envía su propio pedido tampoco lo borra', async () => {
    const other = await openApp()
    const sender = await openApp()
    sender.getState().update({ customer, lines: [line], delivery: 'unconfirmed' })
    other.getState().update({ customer: { ...customer, name: 'Ana' }, lines: [line], delivery: 'sending' })
    other.getState().reset()
    expect((await openApp()).getState()).toMatchObject({
      idempotencyKey: sender.getState().idempotencyKey, customer, delivery: 'unconfirmed',
    })
  })

  it('con dos pedidos sin confirmar recupera primero el más viejo y después el otro', async () => {
    vi.useFakeTimers({ now: 1000 })
    const first = await openApp()
    const second = await openApp()
    first.getState().update({ customer, lines: [line], delivery: 'unconfirmed' })
    vi.setSystemTime(2000)
    second.getState().update({ customer: { ...customer, name: 'Ana' }, lines: [line], delivery: 'unconfirmed' })
    vi.useRealTimers()
    const reopened = await openApp()
    expect(reopened.getState().customer.name).toBe('Luis')
    reopened.getState().reset()
    expect((await openApp()).getState().customer.name).toBe('Ana')
  })

  it('al salir se borra aunque lo haya enviado otra ventana', async () => {
    const other = await openApp()
    const sender = await openApp()
    sender.getState().update({ customer, delivery: 'unconfirmed' })
    other.getState().clear()
    expect(JSON.stringify({ ...localStorage })).not.toContain('Luis')
  })

  // Con la clave vieja, si otra ventana guardó el original, la base devolvería ese pedido.
  it('al volver a editar después de un rechazo usa otra clave y conserva los datos', async () => {
    const draft = await openApp()
    draft.getState().update({ customer, lines: [line], delivery: 'unconfirmed' })
    const { idempotencyKey } = draft.getState()
    draft.getState().unlock()
    expect(draft.getState()).toMatchObject({ customer, lines: [line], delivery: 'editing' })
    expect(draft.getState().idempotencyKey).not.toBe(idempotencyKey)
    expect(JSON.stringify({ ...localStorage })).not.toContain('Luis')
  })

  it.each(['{roto', 'null', '{}'])('ignora un contenido guardado que no sirve: %s', async (content) => {
    const before = await openApp()
    before.getState().update({ customer, delivery: 'unconfirmed' })
    for (const key of Object.keys(localStorage)) localStorage.setItem(key, content)
    expect((await openApp()).getState()).toMatchObject({ delivery: 'editing', lines: [] })
  })

  it('al terminar no queda nada del pedido', async () => {
    const before = await openApp()
    before.getState().update({ customer, lines: [line], delivery: 'unconfirmed' })
    before.getState().reset()
    expect(JSON.stringify({ ...localStorage })).not.toContain('Luis')
    expect((await openApp()).getState().delivery).toBe('editing')
  })
})
