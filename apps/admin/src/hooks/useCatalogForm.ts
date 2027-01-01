import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { errorMessage } from '../lib/errors'

/** Guarda y vuelve al listado. Si falla, el formulario queda como estaba para reintentar. */
export function useCatalogForm() {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
      await navigate('/menu')
    } catch (cause) {
      setError(errorMessage(cause, 'No se pudo guardar. Volver a intentar.'))
      setBusy(false)
    }
  }

  return { busy, error, setError, submit }
}
