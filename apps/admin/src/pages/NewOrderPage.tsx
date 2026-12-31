import { ORDER_CHANNEL_LABELS, PAYMENT_METHOD_LABELS, type PaymentMethod } from '@tamal/shared'
import { useState, type FormEvent } from 'react'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { ConfirmButton } from '../components/ConfirmButton'
import { DishPicker } from '../components/DishPicker'
import { TransferNotice } from '../components/TransferNotice'
import { addLine, changeQuantity, draftProblem, draftTotal, sellableDishes, type DraftCustomer } from '../domain/draftOrder'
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
  const { catalog, error: catalogError, reload } = useCatalog()
  const { idempotencyKey, lines, customer, channel, paymentMethod, delivery, update, unlock, reset } = useDraftOrder()
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<CreatedOrder | null>(null)

  const busy = delivery === 'sending'
  const locked = delivery !== 'editing'
  const dishes = sellableDishes(catalog?.dishes ?? [])

  function setCustomer(field: keyof DraftCustomer, value: string) {
    update({ customer: { ...customer, [field]: value } })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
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
      void reload()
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
      <div className={styles.columns}>
        <section aria-labelledby="menu-del-dia" className={styles.form}>
          <h2 id="menu-del-dia">Menú del día</h2>
          {catalogError && (
            <div role="alert">
              <p className="error">{catalogError}</p>
              <button className="button" type="button" onClick={() => void reload()}>Reintentar</button>
            </div>
          )}
          {!catalog && !catalogError && <p role="status">Cargando menú…</p>}
          {catalog && dishes.length === 0 && <p className="muted">No hay platos en el menú de hoy.</p>}
          <fieldset disabled={locked} className={styles.lockable}>
            <ul className={styles.dishes}>
              {dishes.map((dish) => (
                <DishPicker key={dish.id} dish={dish} sides={catalog?.sides ?? []}
                  onAdd={(sides, extra) => { setCreated(null); update({ lines: addLine(lines, dish, sides, extra) }) }} />
              ))}
            </ul>
          </fieldset>
        </section>

        <form className={styles.form} onSubmit={handleSubmit} noValidate aria-label="Datos del pedido">
          <h2>Pedido</h2>
          {lines.length === 0 && <p className="muted">Todavía no hay platos.</p>}
          <fieldset disabled={locked} className={styles.lockable}>
            <ul className={styles.lines}>
              {lines.map((line) => (
                <li key={line.key} className={styles.line}>
                  <div>
                    <p><strong>{line.dishName}</strong></p>
                    <p className="muted">
                      {[...line.sides.map((side) => side.name), ...(line.extra ? [`${line.extra.name} (extra)`] : [])].join(' + ')}
                    </p>
                    <p>{formatMoney(line.unitPrice * line.quantity)}</p>
                  </div>
                  <div className={styles.quantity}>
                    <button className="button" type="button" aria-label={`Quitar un ${line.dishName}`}
                      onClick={() => update({ lines: changeQuantity(lines, line.key, -1) })}>−</button>
                    <span>{line.quantity}</span>
                    <button className="button" type="button" aria-label={`Sumar un ${line.dishName}`}
                      onClick={() => update({ lines: changeQuantity(lines, line.key, 1) })}>+</button>
                  </div>
                </li>
              ))}
            </ul>

            <label className="field">
              <span>Nombre</span>
              <input value={customer.name} maxLength={80} autoComplete="off"
                onChange={(event) => setCustomer('name', event.target.value)} />
            </label>
            <label className="field">
              <span>Apellido</span>
              <input value={customer.lastname} maxLength={80} autoComplete="off"
                onChange={(event) => setCustomer('lastname', event.target.value)} />
            </label>
            <label className="field">
              <span>Teléfono (opcional)</span>
              <input type="tel" value={customer.phone} autoComplete="off"
                onChange={(event) => setCustomer('phone', event.target.value)} />
            </label>
            <label className="field">
              <span>Notas (opcional)</span>
              <textarea rows={2} value={customer.notes} onChange={(event) => setCustomer('notes', event.target.value)} />
            </label>

            <ChoiceGroup legend="Canal" options={CHANNELS} value={channel} onChange={(value) => update({ channel: value })} />
            <ChoiceGroup legend="Pago" options={PAYMENTS} value={paymentMethod ?? 'NONE'}
              onChange={(value) => update({ paymentMethod: value === 'NONE' ? null : value })} />
            {paymentMethod === 'TRANSFERENCIA' && <TransferNotice />}
          </fieldset>

          <p className={styles.total}><span>Total</span><span>{formatMoney(draftTotal(lines))}</span></p>
          {error && <p className="error" role="alert">{error}</p>}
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
        </form>
      </div>
    </div>
  )
}
