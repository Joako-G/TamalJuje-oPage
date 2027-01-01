import {
  normalizeArgentineMobilePhone, type OrderChannel, type OrderStatus, type PaymentMethod, type PaymentStatus,
} from '@tamal/shared'
import type { Side } from '../domain/catalog'
import { toOrderItems, type DraftCustomer, type DraftLine } from '../domain/draftOrder'
import { canEdit, type Order, type OrderAction } from '../domain/order'
import { localDate, utcTimestamp } from '../lib/format'
import { supabase } from '../lib/supabase'

const ORDER_COLUMNS = `
  id, order_number, status, order_channel, customer_name, customer_lastname, customer_phone_e164, notes, total,
  payment_status, payment_method, payment_updated_by, created_at, created_by, prepared_by, revision,
  order_items (
    id, dish_name, quantity, created_at, side_name_1, side_name_2, extra_side_id, extra_side_name,
    order_item_sides ( side_name, kind, position )
  )
` as const

/** Lo que se agregó al editar queda al final. Los de un mismo guardado comparten la hora. */
function byCreation(a: { id: string; created_at: string }, b: { id: string; created_at: string }): number {
  return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
}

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
    revision: row.revision,
    items: row.order_items.toSorted(byCreation).map((item) => {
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

/** total: el que se vio al cobrar. Si alguien editó el pedido mientras tanto, la base lo rechaza. */
export async function chargeOrder(orderId: string, method: PaymentMethod, total: number): Promise<void> {
  const { error } = await supabase.rpc('set_manual_payment_status', {
    p_order_id: orderId, p_payment_status: 'PAGADO', p_payment_method: method, p_expected_total: total,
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

export interface OrderToEdit {
  id: string
  number: number
  /** La versión que se abrió. Si otra persona editó el pedido mientras tanto, la base rechaza el cambio. */
  revision: number
  editable: boolean
  lines: DraftLine[]
  customer: DraftCustomer
}

export async function fetchOrderToEdit(orderId: string): Promise<OrderToEdit | null> {
  const { data, error } = await supabase
    .from('orders')
    .select(`
      id, order_number, revision, status, payment_status, customer_name, customer_lastname, customer_phone_e164, notes,
      order_items ( id, dish_id, dish_name, quantity, unit_price, created_at, side_name_1, side_name_2, extra_side_id, extra_side_name )
    `)
    .eq('id', orderId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null

  // Las guarniciones de un ítem que ya estaba solo se muestran: a la base vuelve su id.
  const side = (name: string, isExtra: boolean): Side => ({ id: name, name, isAvailable: true, isExtra })
  return {
    id: data.id,
    number: data.order_number,
    revision: data.revision,
    editable: canEdit({ status: data.status as OrderStatus, paymentStatus: data.payment_status as PaymentStatus }),
    customer: {
      name: data.customer_name, lastname: data.customer_lastname,
      phone: data.customer_phone_e164 ?? '', notes: data.notes ?? '',
    },
    lines: data.order_items.toSorted(byCreation).map((item) => ({
      key: `item:${item.id}`,
      itemId: item.id,
      dishId: item.dish_id,
      dishName: item.dish_name,
      unitPrice: item.unit_price,
      quantity: item.quantity,
      sides: [item.side_name_1, item.side_name_2].filter((name) => name !== null).map((name) => side(name, false)),
      extra: item.extra_side_id ? side(item.extra_side_name ?? 'Guarnición extra', true) : null,
    })),
  }
}

export async function updateOrder({ id, revision, lines, customer }: Pick<OrderToEdit, 'id' | 'revision' | 'lines' | 'customer'>): Promise<void> {
  const { error } = await supabase.rpc('update_order', {
    p_order_id: id,
    p_revision: revision,
    p_customer_name: customer.name.trim(),
    p_customer_lastname: customer.lastname.trim(),
    // La función acepta null, pero los tipos generados no lo reflejan en los argumentos.
    p_customer_phone_e164: normalizeArgentineMobilePhone(customer.phone) as string,
    p_notes: customer.notes.trim(),
    p_items: toOrderItems(lines),
  })
  if (error) throw error
}
