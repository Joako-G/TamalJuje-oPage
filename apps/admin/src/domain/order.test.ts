// @vitest-environment node
import type { OrderStatus, StaffRole } from '@tamal/shared'
import { describe, expect, it } from 'vitest'
import { canCharge, canEdit, canRefund, canUndoCharge, groupOrders, orderActions, type Order } from './order'

const ME = 'yo'

function order(changes: Partial<Order> = {}): Order {
  return {
    id: 'o1', number: 1, status: 'CONFIRMADO', channel: 'MOSTRADOR', customer: 'Ana Paz', phone: null, notes: null,
    total: 5000, paymentStatus: 'PENDIENTE', paymentMethod: null, createdAt: '2026-12-30T15:00:00Z',
    createdBy: ME, preparedBy: null, paymentUpdatedBy: null, revision: 0, items: [], ...changes,
  }
}

const actions = (changes: Partial<Order>, role: StaffRole = 'PEDIDOS') =>
  orderActions(order(changes), { userId: ME, role })

describe('orderActions', () => {
  it('un pedido web se acepta o se rechaza', () => {
    expect(actions({ status: 'PENDIENTE_CONFIRMACION' })).toEqual(['accept', 'reject'])
  })

  it('un pedido sin asignar se puede tomar', () => {
    expect(actions({ status: 'CONFIRMADO' })).toEqual(['claim', 'cancel'])
  })

  it('quien lo prepara puede terminarlo o liberarlo', () => {
    expect(actions({ status: 'EN_PREPARACION', preparedBy: ME })).toEqual(['ready', 'release', 'cancel'])
  })

  it('para el resto aparece como tomado y no lo pueden agarrar', () => {
    const result = actions({ status: 'EN_PREPARACION', preparedBy: 'otra' })
    expect(result).not.toContain('claim')
    expect(result).not.toContain('ready')
    expect(result).not.toContain('release')
  })

  it('un ADMIN puede terminar o liberar el pedido de otra persona', () => {
    expect(actions({ status: 'EN_PREPARACION', preparedBy: 'otra' }, 'ADMIN')).toEqual(['ready', 'release', 'cancel'])
  })

  it('un pedido listo y pagado se entrega', () => {
    expect(actions({ status: 'LISTO', paymentStatus: 'PAGADO' })).toEqual(['deliver', 'cancel'])
  })

  it('sin pago confirmado solo un ADMIN puede entregar', () => {
    expect(actions({ status: 'LISTO' })).toEqual(['cancel'])
    expect(actions({ status: 'LISTO' }, 'CATALOGO')).toEqual(['cancel'])
    expect(actions({ status: 'LISTO' }, 'ADMIN')).toEqual(['deliverUnpaid', 'cancel'])
  })

  it('solo un ADMIN anula un pedido entregado', () => {
    expect(actions({ status: 'ENTREGADO' })).toEqual([])
    expect(actions({ status: 'ENTREGADO' }, 'ADMIN')).toEqual(['void'])
  })

  it.each<OrderStatus>(['CANCELADO', 'RECHAZADO', 'EXPIRADO'])('un pedido %s no tiene acciones', (status) => {
    expect(actions({ status }, 'ADMIN')).toEqual([])
  })
})

describe('cobro', () => {
  it('se cobra un pedido aceptado y sin pagar, aunque ya se haya entregado', () => {
    expect(canCharge(order({ status: 'CONFIRMADO' }))).toBe(true)
    expect(canCharge(order({ status: 'ENTREGADO' }))).toBe(true)
  })

  it('no se cobra un pedido pagado, cancelado o sin confirmar', () => {
    expect(canCharge(order({ paymentStatus: 'PAGADO' }))).toBe(false)
    expect(canCharge(order({ status: 'CANCELADO' }))).toBe(false)
    expect(canCharge(order({ status: 'PENDIENTE_CONFIRMACION' }))).toBe(false)
  })

  it('un cobro equivocado se corrige mientras el pedido no se entregó', () => {
    expect(canUndoCharge(order({ paymentStatus: 'PAGADO' }))).toBe(true)
    expect(canUndoCharge(order({ paymentStatus: 'PAGADO', status: 'ENTREGADO' }))).toBe(false)
    expect(canUndoCharge(order())).toBe(false)
  })

  it('se devuelve el dinero de un pedido pagado que se canceló', () => {
    expect(canRefund(order({ paymentStatus: 'PAGADO', status: 'CANCELADO' }))).toBe(true)
  })

  it('no hay nada que devolver si no se pagó, ya se devolvió o el pedido sigue en pie', () => {
    expect(canRefund(order({ status: 'CANCELADO' }))).toBe(false)
    expect(canRefund(order({ paymentStatus: 'ANULADO', status: 'CANCELADO' }))).toBe(false)
    expect(canRefund(order({ paymentStatus: 'PAGADO', status: 'LISTO' }))).toBe(false)
    expect(canRefund(order({ paymentStatus: 'PAGADO', status: 'ENTREGADO' }))).toBe(false)
  })
})

describe('groupOrders', () => {
  it('ordena los pendientes por llegada y los terminados al revés', () => {
    const groups = groupOrders([
      order({ id: 'b', createdAt: '2026-12-30T16:00:00Z' }),
      order({ id: 'a', createdAt: '2026-12-30T15:00:00Z' }),
      order({ id: 'c', status: 'ENTREGADO', createdAt: '2026-12-30T13:00:00Z' }),
      order({ id: 'd', status: 'CANCELADO', createdAt: '2026-12-30T14:00:00Z' }),
    ])
    const ids = (key: string) => groups.find((group) => group.key === key)?.orders.map(({ id }) => id)
    expect(ids('CONFIRMADO')).toEqual(['a', 'b'])
    expect(ids('TERMINADOS')).toEqual(['d', 'c'])
    expect(ids('LISTO')).toEqual([])
  })
})

describe('canEdit', () => {
  it.each([
    ['PENDIENTE_CONFIRMACION', true], ['CONFIRMADO', true], ['EN_PREPARACION', true], ['LISTO', false],
    ['ENTREGADO', false], ['CANCELADO', false], ['RECHAZADO', false], ['EXPIRADO', false],
  ] as const)('sin pagar en %s: %s', (status, expected) => {
    expect(canEdit({ status, paymentStatus: 'PENDIENTE' })).toBe(expected)
  })

  it.each(['PAGADO', 'ANULADO'] as const)('con el pago %s no se edita', (paymentStatus) => {
    expect(canEdit({ status: 'CONFIRMADO', paymentStatus })).toBe(false)
  })
})
