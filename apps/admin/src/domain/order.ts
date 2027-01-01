import {
  hasStaffRole, ORDER_STATUS_LABELS,
  type OrderChannel, type OrderStatus, type PaymentMethod, type PaymentStatus, type StaffRole,
} from '@tamal/shared'

export interface OrderItem {
  id: string
  dishName: string
  quantity: number
  sides: string[]
  extras: string[]
}

export interface Order {
  id: string
  number: number
  status: OrderStatus
  channel: OrderChannel
  customer: string
  phone: string | null
  notes: string | null
  total: number
  paymentStatus: PaymentStatus
  paymentMethod: PaymentMethod | null
  createdAt: string
  createdBy: string | null
  preparedBy: string | null
  paymentUpdatedBy: string | null
  /** Cuántas veces se editó. */
  revision: number
  items: OrderItem[]
}

export type OrderAction =
  | 'accept' | 'reject' | 'claim' | 'ready' | 'release' | 'deliver' | 'deliverUnpaid' | 'cancel' | 'void'

interface Actor {
  userId: string
  role: StaffRole
}

/**
 * Qué puede hacer una persona con un pedido. Anticipa las reglas de las RPC para no
 * mostrar botones que van a fallar; quien decide es la base.
 */
export function orderActions(order: Order, actor: Actor): OrderAction[] {
  const isAdmin = hasStaffRole(actor.role, 'ADMIN')
  switch (order.status) {
    case 'PENDIENTE_CONFIRMACION':
      return ['accept', 'reject']
    case 'CONFIRMADO':
      return ['claim', 'cancel']
    case 'EN_PREPARACION':
      return order.preparedBy === actor.userId || isAdmin ? ['ready', 'release', 'cancel'] : ['cancel']
    case 'LISTO':
      if (order.paymentStatus === 'PAGADO') return ['deliver', 'cancel']
      return isAdmin ? ['deliverUnpaid', 'cancel'] : ['cancel']
    case 'ENTREGADO':
      return isAdmin ? ['void'] : []
    default:
      return []
  }
}

const CHARGEABLE: OrderStatus[] = ['CONFIRMADO', 'EN_PREPARACION', 'LISTO', 'ENTREGADO']
const IN_PROGRESS: OrderStatus[] = ['CONFIRMADO', 'EN_PREPARACION', 'LISTO']

export function canCharge(order: Order): boolean {
  return order.paymentStatus === 'PENDIENTE' && CHARGEABLE.includes(order.status)
}

export function canUndoCharge(order: Order): boolean {
  return order.paymentStatus === 'PAGADO' && IN_PROGRESS.includes(order.status)
}

/** Un pedido cancelado que sigue pagado es dinero que falta devolver. */
export function canRefund(order: Order): boolean {
  return order.paymentStatus === 'PAGADO' && order.status === 'CANCELADO'
}

const EDITABLE: OrderStatus[] = ['PENDIENTE_CONFIRMACION', 'CONFIRMADO', 'EN_PREPARACION']

/** Uno cobrado no se edita: el total quedaría distinto de lo que pagó el cliente. */
export function canEdit(order: Pick<Order, 'status' | 'paymentStatus'>): boolean {
  return order.paymentStatus === 'PENDIENTE' && EDITABLE.includes(order.status)
}

export interface OrderGroup {
  key: 'PENDIENTE_CONFIRMACION' | 'CONFIRMADO' | 'EN_PREPARACION' | 'LISTO' | 'TERMINADOS'
  title: string
  orders: Order[]
}

const ACTIVE_KEYS = ['PENDIENTE_CONFIRMACION', 'CONFIRMADO', 'EN_PREPARACION', 'LISTO'] as const

export function isFinished(order: Order): boolean {
  return !ACTIVE_KEYS.some((key) => key === order.status)
}

export function groupOrders(orders: Order[]): OrderGroup[] {
  const oldestFirst = orders.toSorted((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
  return [
    ...ACTIVE_KEYS.map((key) => ({
      key, title: ORDER_STATUS_LABELS[key], orders: oldestFirst.filter((order) => order.status === key),
    })),
    { key: 'TERMINADOS', title: 'Terminados', orders: oldestFirst.filter(isFinished).toReversed() },
  ]
}
