import { useCallback, useEffect, useState } from 'react'
import type { Catalog } from '../domain/catalog'
import { errorMessage } from '../lib/errors'
import { fetchCatalog } from '../services/catalogService'

export function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setCatalog(await fetchCatalog())
      setError(null)
    } catch (cause) {
      setError(errorMessage(cause, 'No se pudo cargar el menú.'))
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
