import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Catalog } from '../domain/catalog'
import { useCatalog } from '../hooks/useCatalog'

interface Props {
  children: (catalog: Catalog) => ReactNode
}

/** Espera el catálogo antes de mostrar un formulario. */
export function CatalogLoader({ children }: Props) {
  const { catalog, error, reload } = useCatalog()
  if (catalog) return children(catalog)
  if (!error) return <p role="status">Cargando…</p>
  return (
    <div role="alert">
      <p className="error">{error}</p>
      <button className="button" type="button" onClick={() => void reload()}>Reintentar</button>
    </div>
  )
}

export function MissingItem({ message }: { message: string }) {
  return (
    <div style={{ display: 'grid', gap: '1rem', justifyItems: 'start' }}>
      <p>{message}</p>
      <Link className="button" to="/menu">Volver al menú</Link>
    </div>
  )
}
