import {
  ORDER_CHANNEL_LABELS, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, type PaymentMethod,
} from '@tamal/shared'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { canCharge, canEdit, canRefund, canUndoCharge, isFinished, orderActions, type Order, type OrderAction } from '../domain/order'
import { formatMoney, formatOrderTime } from '../lib/format'
import type { StaffMember } from '../services/staffService'
import { ChargeForm } from './ChargeForm'
import { ConfirmButton } from './ConfirmButton'
import styles from './OrderCard.module.css'

interface ActionCopy {
  label: string
  /** Si está, la acción pide confirmación. */
  question?: string
  danger?: boolean
}

const ACTION_COPY: Record<OrderAction, ActionCopy> = {
  accept: { label: 'Aceptar' },
  reject: { label: 'Rechazar', question: '¿Rechazar el pedido?', danger: true },
  claim: { label: 'Yo lo preparo' },
  ready: { label: 'Listo' },
  release: { label: 'Liberar' },
  deliver: { label: 'Entregado' },
  deliverUnpaid: { label: 'Entregar sin pago', question: '¿Entregar sin el pago confirmado?' },
  cancel: { label: 'Cancelar pedido', question: '¿Cancelar el pedido?', danger: true },
  void: { label: 'Anular entrega', question: '¿Anular un pedido ya entregado?', danger: true },
}

const MAIN_ACTIONS: OrderAction[] = ['accept', 'claim', 'ready', 'deliver']

interface Props {
  order: Order
  staff: StaffMember
  names: Map<string, string>
  busy: boolean
  error: string | null
  onAction: (action: OrderAction) => void
  onCharge: (method: PaymentMethod) => void
  onUndoCharge: () => void
  onRefund: () => void
}

export function OrderCard({ order, staff, names, busy, error, onAction, onCharge, onUndoCharge, onRefund }: Props) {
  const [charging, setCharging] = useState(false)

  function personName(id: string | null): string | null {
    if (!id) return null
    return id === staff.userId ? `${staff.displayName} (yo)` : names.get(id) ?? 'otra persona'
  }

  const createdBy = personName(order.createdBy)
  const preparedBy = personName(order.preparedBy)
  const paidTo = order.paymentStatus === 'PAGADO' ? personName(order.paymentUpdatedBy) : null
  const isMine = order.status === 'EN_PREPARACION' && order.preparedBy === staff.userId
  const actions = orderActions(order, staff)
  const waitsForPayment = order.status === 'LISTO' && canCharge(order) && !actions.includes('deliverUnpaid')
  const headingId = `pedido-${order.id}`

  return (
    <article className={isMine ? `${styles.card} ${styles.mine}` : styles.card} aria-labelledby={headingId} aria-busy={busy}>
      <div className={styles.top}>
        <div>
          <h3 id={headingId} className={styles.number}>#{order.number} · {order.customer}</h3>
          <p className="muted">
            {ORDER_CHANNEL_LABELS[order.channel]} · {formatOrderTime(order.createdAt, new Date())}
            {createdBy && ` · Lo tomó ${createdBy}`}
            {order.revision > 0 && <> · <strong className={styles.edited}>Editado</strong></>}
          </p>
          {order.phone && <p><a href={`tel:${order.phone}`} style={{ color: 'var(--info)' }}>{order.phone}</a></p>}
        </div>
        {/* Los pendientes ya están agrupados por estado. */}
        {isFinished(order) && <strong>{ORDER_STATUS_LABELS[order.status]}</strong>}
      </div>

      {preparedBy && <p>{order.status === 'EN_PREPARACION' ? 'Lo prepara' : 'Lo preparó'} <strong>{preparedBy}</strong></p>}

      <ul className={styles.items}>
        {order.items.map((item) => (
          <li key={item.id}>
            <p className={styles.dish}>{item.quantity} × {item.dishName}</p>
            {item.sides.length > 0 && <p className={styles.sides}>{item.sides.join(' + ')}</p>}
            {item.extras.map((extra) => <p key={extra} className={`${styles.sides} ${styles.extra}`}>+ {extra}</p>)}
          </li>
        ))}
      </ul>

      {order.notes && <p className={styles.notes}>{order.notes}</p>}

      <div className={styles.payment}>
        <p>
          <strong>{formatMoney(order.total)}</strong>{' · '}
          <span className={order.paymentStatus === 'PAGADO' ? styles.paid : styles.unpaid}>
            {PAYMENT_STATUS_LABELS[order.paymentStatus]}
          </span>
          {order.paymentStatus === 'PAGADO' && order.paymentMethod && ` · ${PAYMENT_METHOD_LABELS[order.paymentMethod]}`}
          {paidTo && ` · Cobró ${paidTo}`}
        </p>
        {canCharge(order) && !charging && (
          <button className="button" type="button" disabled={busy} onClick={() => setCharging(true)}>Cobrar</button>
        )}
        {canUndoCharge(order) && (
          <ConfirmButton label="Corregir cobro" question="¿Volver a sin pagar?" disabled={busy} onConfirm={onUndoCharge} />
        )}
        {canRefund(order) && (
          <ConfirmButton label="Registrar devolución" question="¿Ya se devolvió el dinero?" disabled={busy} onConfirm={onRefund} />
        )}
      </div>
      {canCharge(order) && charging && (
        <ChargeForm disabled={busy} onClose={() => setCharging(false)}
          onCharge={(method) => { setCharging(false); onCharge(method) }} />
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {waitsForPayment && <p className="muted">Falta confirmar el pago para entregar.</p>}

      <div className={styles.actions}>
        {canEdit(order) && <Link className="button" to={`/pedidos/${order.id}/editar`}>Editar</Link>}
        {actions.map((action) => {
          const { label, question, danger } = ACTION_COPY[action]
          if (question) {
            return (
              <ConfirmButton key={action} label={label} question={question} danger={danger} disabled={busy}
                onConfirm={() => onAction(action)} />
            )
          }
          return (
            <button key={action} type="button" disabled={busy} onClick={() => onAction(action)}
              className={MAIN_ACTIONS.includes(action) ? 'button button-primary' : 'button'}>
              {label}
            </button>
          )
        })}
      </div>
    </article>
  )
}
