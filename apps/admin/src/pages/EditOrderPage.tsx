import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ConfirmButton } from '../components/ConfirmButton'
import { OrderEditor } from '../components/OrderEditor'
import { draftProblem } from '../domain/draftOrder'
import { useCatalog } from '../hooks/useCatalog'
import { errorMessage } from '../lib/errors'
import { fetchOrderToEdit, updateOrder, type OrderToEdit } from '../services/ordersService'
import styles from './NewOrderPage.module.css'

type Loaded = { order: OrderToEdit | null } | { error: string }

export function EditOrderPage() {
  const { id = '' } = useParams()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  // Cada lectura arma el formulario de nuevo con lo que hay en la base.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    fetchOrderToEdit(id)
      .then((order) => { if (current) setLoaded({ order }) })
      .catch((cause: unknown) => {
        if (current) setLoaded({ error: errorMessage(cause, 'No se pudo cargar el pedido.') })
      })
    return () => { current = false }
  }, [id, attempt])

  function reload() {
    setLoaded(null)
    setAttempt(attempt + 1)
  }

  const order = loaded && 'order' in loaded ? loaded.order : null

  return (
    <div className={styles.page}>
      <h1>{order ? `Editar pedido #${order.number}` : 'Editar pedido'}</h1>
      {!loaded && <p role="status">Cargando pedido…</p>}
      {loaded && 'error' in loaded && (
        <div role="alert">
          <p className="error">{loaded.error}</p>
          <button className="button" type="button" onClick={reload}>Reintentar</button>
        </div>
      )}
      {loaded && 'order' in loaded && !order && <p>Este pedido no existe. <Link to="/">Volver a los pedidos</Link></p>}
      {order && !order.editable && (
        <p>
          Solo se edita un pedido que todavía no está listo ni cobrado. <Link to="/">Volver a los pedidos</Link>
        </p>
      )}
      {order?.editable && <EditForm key={order.id} order={order} onReload={reload} />}
    </div>
  )
}

function EditForm({ order, onReload }: { order: OrderToEdit; onReload: () => void }) {
  const navigate = useNavigate()
  const catalogState = useCatalog()
  const [lines, setLines] = useState(order.lines)
  const [customer, setCustomer] = useState(order.customer)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rejected, setRejected] = useState(false)

  async function handleSave() {
    if (busy) return
    const problem = draftProblem(lines, customer)
    setError(problem)
    if (problem) return
    setBusy(true)
    try {
      await updateOrder({ id: order.id, revision: order.revision, lines, customer })
      await navigate('/')
    } catch (cause) {
      // Si el envío anterior sí se guardó, al reintentar la base avisa que el pedido cambió.
      setError(errorMessage(cause, 'No se pudo guardar el pedido. Volver a intentar.'))
      setRejected(true)
      setBusy(false)
      void catalogState.reload()
    }
  }

  return (
    <OrderEditor catalogState={catalogState} lines={lines} customer={customer} locked={busy} error={error}
      onLines={setLines} onCustomer={setCustomer} onSubmit={() => void handleSave()}>
      <p className="muted">Lo que ya estaba pedido conserva su precio.</p>
      <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
      {rejected && (
        <ConfirmButton label="Volver a abrir el pedido" question="¿Descartar los cambios?" disabled={busy} onConfirm={onReload} />
      )}
      <Link className="button" to="/">Cancelar</Link>
    </OrderEditor>
  )
}
