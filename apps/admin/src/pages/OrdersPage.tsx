import { useEffect, useState } from 'react'
import { useStaff } from '../auth/sessionContext'
import { OrderCard } from '../components/OrderCard'
import { groupOrders, type Order } from '../domain/order'
import { useNow } from '../hooks/useNow'
import { useOrders } from '../hooks/useOrders'
import { errorMessage } from '../lib/errors'
import { chargeOrder, refundOrder, runOrderAction, undoCharge } from '../services/ordersService'
import { fetchStaffNames } from '../services/staffService'
import styles from './OrdersPage.module.css'

const NO_NAMES = new Map<string, string>()

function without<T>(values: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(values).filter(([id]) => id !== key))
}

export function OrdersPage() {
  const staff = useStaff()
  const { orders, error, live, reload } = useOrders()
  const now = useNow()
  const [names, setNames] = useState(NO_NAMES)
  // Por pedido: una acción que tarda no puede frenar el resto de la cocina.
  const [busy, setBusy] = useState<Record<string, true>>({})
  const [failures, setFailures] = useState<Record<string, string>>({})

  useEffect(() => {
    // Sin los nombres el panel sigue sirviendo: la tarjeta dice "otra persona".
    fetchStaffNames().then(setNames).catch(() => undefined)
  }, [])

  async function run(orderId: string, task: () => Promise<void>) {
    setBusy((current) => ({ ...current, [orderId]: true }))
    setFailures((current) => without(current, orderId))
    try {
      await task()
    } catch (cause) {
      const message = errorMessage(cause, 'No se pudo completar la acción. Volver a intentar.')
      setFailures((current) => ({ ...current, [orderId]: message }))
    }
    // También después de un rechazo: casi siempre es porque alguien cambió el pedido antes.
    await reload()
    setBusy((current) => without(current, orderId))
  }

  function renderCards(list: Order[]) {
    return (
      <div className={styles.grid}>
        {list.map((order) => (
          <OrderCard key={order.id} order={order} staff={staff} names={names} now={now}
            busy={order.id in busy}
            error={failures[order.id] ?? null}
            onAction={(action) => run(order.id, () => runOrderAction(order.id, action))}
            onCharge={(method) => run(order.id, () => chargeOrder(order.id, method, order.total))}
            onUndoCharge={() => run(order.id, () => undoCharge(order.id))}
            onRefund={() => run(order.id, () => refundOrder(order.id))} />
        ))}
      </div>
    )
  }

  const groups = groupOrders(orders ?? [])
  const active = groups.filter((group) => group.key !== 'TERMINADOS' && group.orders.length > 0)
  const finished = groups.find((group) => group.key === 'TERMINADOS')?.orders ?? []

  return (
    <div className={styles.page}>
      <h1>Pedidos</h1>
      {live === false && (
        <div className="notice" role="status">
          <p>Sin conexión en tiempo real. Los pedidos nuevos no aparecen solos.</p>
          <button className="button" type="button" onClick={() => void reload()}>Actualizar</button>
        </div>
      )}
      {error && (
        <div role="alert">
          <p className="error">{error}</p>
          <button className="button" type="button" onClick={() => void reload()}>Reintentar</button>
        </div>
      )}
      {!orders && !error && <p role="status">Cargando pedidos…</p>}
      {orders && active.length === 0 && <p className="muted">No hay pedidos pendientes.</p>}

      {active.length > 1 && (
        <nav className={styles.jumps} aria-label="Ir a un estado">
          {active.map((group) => (
            <button key={group.key} className={styles.jump} type="button" data-status={group.key}
              onClick={() => document.getElementById(`grupo-${group.key}`)?.scrollIntoView({ behavior: 'smooth' })}>
              {group.title} <span className={styles.count}>{group.orders.length}</span>
            </button>
          ))}
        </nav>
      )}

      <div className={styles.board}>
        {active.map((group) => (
          <section key={group.key} className={styles.group} data-status={group.key} aria-labelledby={`grupo-${group.key}`}>
            <h2 id={`grupo-${group.key}`} className={styles.title}>
              {group.title} <span className={styles.count}>{group.orders.length}</span>
            </h2>
            {renderCards(group.orders)}
          </section>
        ))}
      </div>

      {finished.length > 0 && (
        <details className={styles.finished}>
          <summary>Terminados ({finished.length})</summary>
          {renderCards(finished)}
        </details>
      )}
    </div>
  )
}
