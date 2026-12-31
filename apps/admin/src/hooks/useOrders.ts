import { useCallback, useEffect, useRef, useState } from 'react'
import type { Order } from '../domain/order'
import { errorMessage } from '../lib/errors'
import { fetchOrders, subscribeToOrders } from '../services/ordersService'

/** Junta en una sola consulta los avisos que llegan casi a la vez. */
const RELOAD_DELAY_MS = 200

export function useOrders() {
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // null: todavía conectando, para no avisar un corte al abrir.
  const [live, setLive] = useState<boolean | null>(null)
  const lastRequest = useRef(0)

  const reload = useCallback(async () => {
    const request = ++lastRequest.current
    try {
      const next = await fetchOrders()
      // Una respuesta vieja que llega tarde no puede pisar a una más nueva.
      if (request !== lastRequest.current) return
      setOrders(next)
      setError(null)
    } catch (cause) {
      if (request === lastRequest.current) setError(errorMessage(cause, 'No se pudieron cargar los pedidos.'))
    }
  }, [])

  useEffect(() => {
    let timer: number | undefined
    function schedule() {
      window.clearTimeout(timer)
      timer = window.setTimeout(reload, RELOAD_DELAY_MS)
    }
    function handleVisibility() {
      if (document.visibilityState === 'visible') schedule()
    }

    schedule()
    const unsubscribe = subscribeToOrders(schedule, (isLive) => {
      setLive(isLive)
      // Al reconectar se recupera lo que pasó durante el corte.
      if (isLive) schedule()
    })
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [reload])

  return { orders, error, live, reload }
}
