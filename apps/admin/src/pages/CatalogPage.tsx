import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DishPhoto } from '../components/DishPhoto'
import { Icon } from '../components/Icon'
import { Switch } from '../components/Switch'
import { useCatalog } from '../hooks/useCatalog'
import { errorMessage } from '../lib/errors'
import { formatMoney } from '../lib/format'
import { setDishEnabled, setDishMenuDay, setSideAvailable } from '../services/catalogService'
import styles from './CatalogPage.module.css'

export function CatalogPage() {
  const { catalog, error: loadError, reload } = useCatalog()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ id: string; message: string } | null>(null)

  async function change(id: string, task: () => Promise<void>) {
    setBusy(true)
    setFailure(null)
    try {
      await task()
    } catch (cause) {
      setFailure({ id, message: errorMessage(cause, 'No se pudo guardar el cambio. Volver a intentar.') })
    }
    // El interruptor muestra siempre lo que quedó en la base.
    await reload()
    setBusy(false)
  }

  const failureOf = (id: string) => failure?.id === id && <p className="error" role="alert">{failure.message}</p>

  return (
    <div className={styles.page}>
      <h1>Menú</h1>
      {loadError && (
        <div role="alert">
          <p className="error">{loadError}</p>
          <button className="button" type="button" onClick={() => void reload()}>Reintentar</button>
        </div>
      )}
      {!catalog && !loadError && <p role="status">Cargando menú…</p>}
      {catalog && (
        <>
          <section className={styles.section} aria-labelledby="platos">
            <div className={styles.heading}>
              <h2 id="platos">Platos</h2>
              <Link className="button button-primary" to="/menu/platos/nuevo"><Icon name="plus" size={18} />Nuevo plato</Link>
            </div>
            <p className="muted">Se venden los platos activos que están en el menú de hoy.</p>
            <ul className={styles.list}>
              {catalog.dishes.map((dish) => (
                <li key={dish.id} className={styles.row}>
                  <DishPhoto url={dish.imageUrl} className={dish.enabled && dish.menuDay ? styles.thumb : `${styles.thumb} ${styles.off}`} />
                  <div className={styles.info}>
                    <strong>{dish.name}</strong>
                    <p className={styles.price}>{formatMoney(dish.price)}</p>
                  </div>
                  <Link className="button" to={`/menu/platos/${dish.id}`} aria-label={`Editar ${dish.name}`}><Icon name="edit" size={18} />Editar</Link>
                  <div className={styles.switches}>
                    <Switch label="En el menú de hoy" subject={dish.name} checked={dish.menuDay} disabled={busy}
                      onChange={(value) => change(dish.id, () => setDishMenuDay(dish.id, value))} />
                    <Switch label="Activo" subject={dish.name} checked={dish.enabled} disabled={busy}
                      onChange={(value) => change(dish.id, () => setDishEnabled(dish.id, value))} />
                  </div>
                  {failureOf(dish.id)}
                </li>
              ))}
            </ul>
          </section>
          <section className={styles.section} aria-labelledby="guarniciones">
            <div className={styles.heading}>
              <h2 id="guarniciones">Guarniciones</h2>
              <Link className="button button-primary" to="/menu/guarniciones/nueva"><Icon name="plus" size={18} />Nueva guarnición</Link>
            </div>
            <ul className={styles.list}>
              {catalog.sides.map((side) => (
                <li key={side.id} className={styles.row}>
                  <strong className={styles.info}>{side.name}{side.isExtra && ' (extra)'}</strong>
                  <Link className="button" to={`/menu/guarniciones/${side.id}`} aria-label={`Editar ${side.name}`}><Icon name="edit" size={18} />Editar</Link>
                  <div className={styles.switches}>
                    <Switch label="Disponible" subject={side.name} checked={side.isAvailable} disabled={busy}
                      onChange={(value) => change(side.id, () => setSideAvailable(side.id, value))} />
                  </div>
                  {failureOf(side.id)}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
