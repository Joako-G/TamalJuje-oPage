import type { FormEvent, ReactNode } from 'react'
import { addLine, changeQuantity, draftTotal, sellableDishes, type DraftCustomer, type DraftLine } from '../domain/draftOrder'
import type { useCatalog } from '../hooks/useCatalog'
import { formatMoney } from '../lib/format'
import { DishPicker } from './DishPicker'
import styles from './OrderEditor.module.css'

interface Props {
  catalogState: ReturnType<typeof useCatalog>
  lines: DraftLine[]
  customer: DraftCustomer
  /** Mientras se envía, o si no se sabe si se guardó. */
  locked: boolean
  error: string | null
  onLines: (lines: DraftLine[]) => void
  onCustomer: (customer: DraftCustomer) => void
  onSubmit: () => void
  /** Campos propios de cada pantalla. */
  fields?: ReactNode
  /** Avisos y botones, debajo del total. */
  children: ReactNode
}

/** Menú a un lado y pedido al otro. Lo usan el pedido nuevo y la edición. */
export function OrderEditor({
  catalogState, lines, customer, locked, error, onLines, onCustomer, onSubmit, fields, children,
}: Props) {
  const { catalog, error: catalogError, reload } = catalogState
  const dishes = sellableDishes(catalog?.dishes ?? [])

  function setCustomer(field: keyof DraftCustomer, value: string) {
    onCustomer({ ...customer, [field]: value })
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSubmit()
  }

  return (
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
                onAdd={(sides, extra) => onLines(addLine(lines, dish, sides, extra))} />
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
                    onClick={() => onLines(changeQuantity(lines, line.key, -1))}>−</button>
                  <span>{line.quantity}</span>
                  <button className="button" type="button" aria-label={`Sumar un ${line.dishName}`}
                    onClick={() => onLines(changeQuantity(lines, line.key, 1))}>+</button>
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
          {fields}
        </fieldset>

        <p className={styles.total}><span>Total</span><span>{formatMoney(draftTotal(lines))}</span></p>
        {error && <p className="error" role="alert">{error}</p>}
        {children}
      </form>
    </div>
  )
}
