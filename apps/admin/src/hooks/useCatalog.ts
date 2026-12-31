import { useCallback, useEffect, useRef, useState } from 'react'
import type { Catalog } from '../domain/catalog'
import { errorMessage } from '../lib/errors'
import { fetchCatalog } from '../services/catalogService'

export function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lastRequest = useRef(0)

  const reload = useCallback(async () => {
    const request = ++lastRequest.current
    try {
      const next = await fetchCatalog()
      // Una respuesta vieja que llega tarde no puede pisar a una más nueva.
      if (request !== lastRequest.current) return
      setCatalog(next)
      setError(null)
    } catch (cause) {
      if (request === lastRequest.current) setError(errorMessage(cause, 'No se pudo cargar el menú.'))
    }
  }, [])

  useEffect(() => {
    function reloadIfVisible() {
      if (document.visibilityState === 'visible') void reload()
    }
    reloadIfVisible()
    document.addEventListener('visibilitychange', reloadIfVisible)
    return () => document.removeEventListener('visibilitychange', reloadIfVisible)
  }, [reload])

  return { catalog, error, reload }
}
