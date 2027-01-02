import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  addLine, changeQuantity, customerErrors, draftTotal, onlyPersonName, onlyPhone, sellableDishes,
  type DraftCustomer, type DraftLine,
} from '../domain/draftOrder'
import type { useCatalog } from '../hooks/useCatalog'
import { useFocusInvalid } from '../hooks/useFocusInvalid'
import { formatMoney } from '../lib/format'
import { DishPhoto } from './DishPhoto'
import { DishPicker } from './DishPicker'
import { TextField } from './TextField'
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
  const photos = new Map(catalog?.dishes.map((dish) => [dish.id, dish.imageUrl]))
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)
  const [openDishId, setOpenDishId] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const errors = customerErrors(customer)
  const rejected = error !== null
  useFocusInvalid(formRef, error)

  function setCustomer(field: keyof DraftCustomer, value: string) {
    onCustomer({ ...customer, [field]: value })
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSubmit()
  }

  return (
    <div className={styles.columns}>
      <section aria-labelledby="menu-del-dia" className={styles.menu}>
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
                open={dish.id === openDishId} onOpenChange={(open) => setOpenDishId(open ? dish.id : null)}
                onAdd={(sides, extra) => onLines(addLine(lines, dish, sides, extra))} />
            ))}
          </ul>
        </fieldset>
        {count > 0 && (
          <button className={`button button-primary ${styles.goToOrder}`} type="button"
            onClick={() => formRef.current?.scrollIntoView({ behavior: 'smooth' })}>
            Ver pedido · {count} {count === 1 ? 'plato' : 'platos'} · {formatMoney(draftTotal(lines))}
          </button>
        )}
      </section>

      <form ref={formRef} className={styles.form} onSubmit={handleSubmit} noValidate aria-label="Datos del pedido">
        <h2>Pedido</h2>
        {lines.length === 0 && <p className="muted">Todavía no hay platos.</p>}
        <fieldset disabled={locked} className={styles.lockable}>
          <ul className={styles.lines}>
            {lines.map((line) => (
              <li key={line.key} className={styles.line}>
                <DishPhoto url={photos.get(line.dishId) ?? null} className={styles.thumb} />
                <div className={styles.detail}>
                  <p><strong>{line.dishName}</strong></p>
                  <p className="muted">
                    {[...line.sides.map((side) => side.name), ...(line.extra ? [`${line.extra.name} (extra)`] : [])].join(' + ')}
                  </p>
                  <p className={styles.price}>{formatMoney(line.unitPrice * line.quantity)}</p>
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

          <div className={styles.pair}>
            <TextField label="Nombre" value={customer.name} maxLength={80} clean={onlyPersonName}
              error={errors.name} showError={rejected} onChange={(value) => setCustomer('name', value)} />
            <TextField label="Apellido" value={customer.lastname} maxLength={80} clean={onlyPersonName}
              error={errors.lastname} showError={rejected} onChange={(value) => setCustomer('lastname', value)} />
          </div>
          <TextField label="Teléfono (opcional)" type="tel" inputMode="tel" value={customer.phone} maxLength={20} clean={onlyPhone}
            error={errors.phone} showError={rejected} onChange={(value) => setCustomer('phone', value)} />
          <TextField label="Notas (opcional)" rows={2} value={customer.notes} maxLength={500}
            onChange={(value) => setCustomer('notes', value)} />
          {fields}
        </fieldset>

        <div className={styles.footer}>
          <p className={styles.total}><span>Total</span><span>{formatMoney(draftTotal(lines))}</span></p>
          {error && <p className="error" role="alert">{error}</p>}
          {children}
        </div>
      </form>
    </div>
  )
}
