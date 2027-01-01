import {
  normalizeArgentineMobilePhone, type OrderChannel, type OrderStatus, type PaymentMethod, type PaymentStatus,
} from '@tamal/shared'
import { toOrderItems, type DraftCustomer, type DraftLine } from '../domain/draftOrder'
import type { Order, OrderAction } from '../domain/order'
import { localDate, utcTimestamp } from '../lib/format'
import { supabase } from '../lib/supabase'

const ORDER_COLUMNS = `
  id, order_number, status, order_channel, customer_name, customer_lastname, customer_phone_e164, notes, total,
  payment_status, payment_method, payment_updated_by, created_at, created_by, prepared_by,
  order_items (
    id, dish_name, quantity, created_at, side_name_1, side_name_2, extra_side_id, extra_side_name,
    order_item_sides ( side_name, kind, position )
  )
` as const

/** Pedidos sin terminar, sin cobrar o sin devolver de cualquier fecha, y todos los de hoy. */
export async function fetchOrders(): Promise<Order[]> {
  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_COLUMNS)
    .or([
      'status.in.(PENDIENTE_CONFIRMACION,CONFIRMADO,EN_PREPARACION,LISTO)',
      'and(status.eq.ENTREGADO,payment_status.eq.PENDIENTE)',
      'and(status.eq.CANCELADO,payment_status.eq.PAGADO)',
      `service_date.eq.${localDate(new Date())}`,
    ].join(','))
    .order('created_at', { ascending: true })
  if (error) throw error

  return data.map((row) => ({
    id: row.id,
    number: row.order_number,
    status: row.status as OrderStatus,
    channel: row.order_channel as OrderChannel,
    customer: `${row.customer_name} ${row.customer_lastname}`,
    phone: row.customer_phone_e164,
    notes: row.notes,
    total: row.total,
    paymentStatus: row.payment_status as PaymentStatus,
    paymentMethod: row.payment_method as PaymentMethod | null,
    createdAt: row.created_at ? utcTimestamp(row.created_at) : new Date().toISOString(),
    createdBy: row.created_by,
    preparedBy: row.prepared_by,
    paymentUpdatedBy: row.payment_updated_by,
    items: row.order_items.map((item) => {
      const sides = item.order_item_sides.toSorted((a, b) => a.position - b.position)
      const standard = sides.filter((side) => side.kind === 'STANDARD').map((side) => side.side_name)
      const extras = sides.filter((side) => side.kind === 'EXTRA').map((side) => side.side_name)
      // La app Expo guarda las guarniciones solo en las columnas del ítem.
      const legacySides = [item.side_name_1, item.side_name_2].filter((name) => name !== null)
      const legacyExtras = item.extra_side_id ? [item.extra_side_name ?? 'Guarnición extra'] : []
      return {
        id: item.id,
        dishName: item.dish_name,
        quantity: item.quantity,
        sides: standard.length > 0 ? standard : legacySides,
        extras: extras.length > 0 ? extras : legacyExtras,
      }
    }),
  }))
}

/**
 * Avisa cuando cambia cualquier pedido y si la conexión en tiempo real está activa.
 * create_staff_order y create_web_reservation escriben todo en una transacción, así que
 * cuando llega el aviso del pedido sus ítems ya están.
 */
export function subscribeToOrders(onChange: () => void, onLive: (live: boolean) => void): () => void {
  const channel = supabase
    .channel(`panel-orders-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, onChange)
    .subscribe((status) => onLive(status === 'SUBSCRIBED'))
  return () => void supabase.removeChannel(channel)
}

async function transition(orderId: string, status: OrderStatus) {
  const { error } = await supabase.rpc('transition_order_status', { p_order_id: orderId, p_new_status: status })
  if (error) throw error
}

export async function runOrderAction(orderId: string, action: OrderAction): Promise<void> {
  switch (action) {
    case 'accept': return transition(orderId, 'CONFIRMADO')
    case 'reject': return transition(orderId, 'RECHAZADO')
    case 'ready': return transition(orderId, 'LISTO')
    case 'deliver':
    case 'deliverUnpaid': return transition(orderId, 'ENTREGADO')
    case 'cancel':
    case 'void': return transition(orderId, 'CANCELADO')
    case 'claim': {
      const { error } = await supabase.rpc('claim_order', { p_order_id: orderId })
      if (error) throw error
      return
    }
    case 'release': {
      const { error } = await supabase.rpc('release_order', { p_order_id: orderId })
      if (error) throw error
    }
  }
}

export async function chargeOrder(orderId: string, method: PaymentMethod): Promise<void> {
  const { error } = await supabase.rpc('set_manual_payment_status', {
    p_order_id: orderId, p_payment_status: 'PAGADO', p_payment_method: method,
  })
  if (error) throw error
}

export async function undoCharge(orderId: string): Promise<void> {
  const { error } = await supabase.rpc('set_manual_payment_status', {
    p_order_id: orderId, p_payment_status: 'PENDIENTE',
  })
  if (error) throw error
}

export async function refundOrder(orderId: string): Promise<void> {
  const { error } = await supabase.rpc('set_manual_payment_status', {
    p_order_id: orderId, p_payment_status: 'ANULADO',
  })
  if (error) throw error
}

export interface NewOrder {
  idempotencyKey: string
  lines: DraftLine[]
  customer: DraftCustomer
  channel: OrderChannel
  paymentMethod: PaymentMethod | null
}

export interface CreatedOrder {
  number: number
  total: number
}

export async function createOrder({ idempotencyKey, lines, customer, channel, paymentMethod }: NewOrder): Promise<CreatedOrder> {
  const { data, error } = await supabase.rpc('create_staff_order', {
    p_idempotency_key: idempotencyKey,
    p_customer_name: customer.name.trim(),
    p_customer_lastname: customer.lastname.trim(),
    // La función acepta null, pero los tipos generados no lo reflejan en los argumentos.
    p_customer_phone_e164: normalizeArgentineMobilePhone(customer.phone) as string,
    p_whatsapp_consent: false,
    p_notes: customer.notes.trim(),
    p_items: toOrderItems(lines),
    p_order_channel: channel,
    p_paid: paymentMethod !== null,
    p_payment_method: paymentMethod ?? undefined,
  })
  if (error) throw error
  const order = data as { order_number: number; total: number }
  return { number: order.order_number, total: order.total }
}
