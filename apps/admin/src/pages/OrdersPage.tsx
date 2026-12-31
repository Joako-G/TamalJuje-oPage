import { useEffect, useState } from 'react'
import { useStaff } from '../auth/sessionContext'
import { OrderCard } from '../components/OrderCard'
import { groupOrders, type Order } from '../domain/order'
import { useOrders } from '../hooks/useOrders'
import { errorMessage } from '../lib/errors'
import { chargeOrder, runOrderAction, undoCharge } from '../services/ordersService'
import { fetchStaffNames } from '../services/staffService'
import styles from './OrdersPage.module.css'

const NO_NAMES = new Map<string, string>()

export function OrdersPage() {
  const staff = useStaff()
  const { orders, error, live, reload } = useOrders()
  const [names, setNames] = useState(NO_NAMES)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [failure, setFailure] = useState<{ orderId: string; message: string } | null>(null)

  useEffect(() => {
    // Sin los nombres el panel sigue sirviendo: la tarjeta dice "otra persona".
    fetchStaffNames().then(setNames).catch(() => undefined)
  }, [])

  async function run(orderId: string, task: () => Promise<void>) {
    setBusyId(orderId)
    setFailure(null)
    try {
      await task()
    } catch (cause) {
      setFailure({ orderId, message: errorMessage(cause, 'No se pudo completar la acción. Volver a intentar.') })
    }
    // También después de un rechazo: casi siempre es porque alguien cambió el pedido antes.
    await reload()
    setBusyId(null)
  }

  function renderCards(list: Order[]) {
    return (
      <div className={styles.grid}>
        {list.map((order) => (
          <OrderCard key={order.id} order={order} staff={staff} names={names}
            busy={busyId !== null}
            error={failure?.orderId === order.id ? failure.message : null}
            onAction={(action) => run(order.id, () => runOrderAction(order.id, action))}
            onCharge={(method) => run(order.id, () => chargeOrder(order.id, method))}
            onUndoCharge={() => run(order.id, () => undoCharge(order.id))} />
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

      {active.map((group) => (
        <section key={group.key} className={styles.group} aria-labelledby={`grupo-${group.key}`}>
          <h2 id={`grupo-${group.key}`} className={styles.title}>
            {group.title} <span className={styles.count}>{group.orders.length}</span>
          </h2>
          {renderCards(group.orders)}
        </section>
      ))}

      {finished.length > 0 && (
        <details className={styles.finished}>
          <summary>Terminados ({finished.length})</summary>
          {renderCards(finished)}
        </details>
      )}
    </div>
  )
}
