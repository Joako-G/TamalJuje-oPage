import { ORDER_CHANNEL_LABELS, PAYMENT_METHOD_LABELS, type PaymentMethod } from '@tamal/shared'
import { useState } from 'react'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { ConfirmButton } from '../components/ConfirmButton'
import { OrderEditor } from '../components/OrderEditor'
import { TransferNotice } from '../components/TransferNotice'
import { draftProblem } from '../domain/draftOrder'
import { useCatalog } from '../hooks/useCatalog'
import { useDraftOrder, type StaffChannel } from '../hooks/useDraftOrder'
import { confirmsNotSaved, errorMessage } from '../lib/errors'
import { formatMoney } from '../lib/format'
import { createOrder, type CreatedOrder } from '../services/ordersService'
import styles from './NewOrderPage.module.css'

const CHANNELS: { value: StaffChannel; label: string }[] = [
  { value: 'MOSTRADOR', label: ORDER_CHANNEL_LABELS.MOSTRADOR },
  { value: 'WHATSAPP', label: ORDER_CHANNEL_LABELS.WHATSAPP },
]

const PAYMENTS: { value: PaymentMethod | 'NONE'; label: string }[] = [
  { value: 'NONE', label: 'Sin pagar' },
  { value: 'EFECTIVO', label: PAYMENT_METHOD_LABELS.EFECTIVO },
  { value: 'TRANSFERENCIA', label: PAYMENT_METHOD_LABELS.TRANSFERENCIA },
  { value: 'MERCADOPAGO', label: PAYMENT_METHOD_LABELS.MERCADOPAGO },
]

export function NewOrderPage() {
  const catalogState = useCatalog()
  const { idempotencyKey, lines, customer, channel, paymentMethod, delivery, update, unlock, reset } = useDraftOrder()
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<CreatedOrder | null>(null)

  const busy = delivery === 'sending'
  const locked = delivery !== 'editing'

  async function handleSubmit() {
    if (busy) return
    const problem = draftProblem(lines, customer)
    setError(problem)
    setCreated(null)
    if (problem) return

    // Si la persona salió durante el envío, el borrador ya es otro y no se toca.
    const isSameDraft = () => useDraftOrder.getState().idempotencyKey === idempotencyKey
    const isRetry = delivery === 'unconfirmed'
    update({ delivery: 'sending' })
    try {
      setCreated(await createOrder({ idempotencyKey, lines, customer, channel, paymentMethod }))
      if (isSameDraft()) reset()
      window.scrollTo({ top: 0 })
    } catch (cause) {
      setError(errorMessage(cause, 'No se pudo crear el pedido. Volver a intentar.'))
      if (isSameDraft()) {
        if (confirmsNotSaved(cause, isRetry)) unlock()
        else update({ delivery: 'unconfirmed' })
      }
      // El rechazo más común es un plato o una guarnición que se acaba de agotar.
      void catalogState.reload()
    }
  }

  return (
    <div className={styles.page}>
      <h1>Nuevo pedido</h1>
      {created && (
        <p className={`notice ${styles.created}`} role="status">
          Pedido #{created.number} creado por {formatMoney(created.total)}.
        </p>
      )}
      <OrderEditor catalogState={catalogState} lines={lines} customer={customer} locked={locked} error={error}
        onLines={(next) => { setCreated(null); update({ lines: next }) }}
        onCustomer={(next) => update({ customer: next })}
        onSubmit={() => void handleSubmit()}
        fields={
          <>
            <ChoiceGroup legend="Canal" options={CHANNELS} value={channel} onChange={(value) => update({ channel: value })} />
            <ChoiceGroup legend="Pago" options={PAYMENTS} value={paymentMethod ?? 'NONE'}
              onChange={(value) => update({ paymentMethod: value === 'NONE' ? null : value })} />
            {paymentMethod === 'TRANSFERENCIA' && <TransferNotice />}
          </>
        }>
        {delivery === 'unconfirmed' && (
          <p className="notice">
            No se sabe si el pedido llegó a guardarse. Reintentar antes de cambiarlo: no se va a duplicar.
          </p>
        )}
        <button className="button button-primary" type="submit" disabled={busy}>
          {busy ? 'Creando…' : delivery === 'unconfirmed' ? 'Reintentar' : 'Crear pedido'}
        </button>
        {lines.length > 0 && (
          <ConfirmButton label="Vaciar" question="¿Vaciar el pedido?" danger disabled={busy}
            onConfirm={() => { setError(null); reset() }} />
        )}
      </OrderEditor>
    </div>
  )
}
