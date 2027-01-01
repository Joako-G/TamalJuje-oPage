import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { CatalogForm } from '../components/CatalogForm'
import { CatalogLoader, MissingItem } from '../components/CatalogLoader'
import { sideProblem, type Catalog, type Side } from '../domain/catalog'
import { useCatalogForm } from '../hooks/useCatalogForm'
import { archiveSide, saveSide } from '../services/catalogService'
import chips from '../components/DishPicker.module.css'
import styles from './CatalogPage.module.css'

export function SideFormPage() {
  const { id } = useParams()
  return (
    <div className={styles.page}>
      <h1>{id ? 'Editar guarnición' : 'Nueva guarnición'}</h1>
      <CatalogLoader>
        {(catalog) => {
          const side = catalog.sides.find((item) => item.id === id) ?? null
          if (id && !side) return <MissingItem message="Esta guarnición ya no está en el menú." />
          return <SideForm catalog={catalog} side={side} />
        }}
      </CatalogLoader>
    </div>
  )
}

function SideForm({ catalog, side }: { catalog: Catalog; side: Side | null }) {
  const { busy, error, setError, submit } = useCatalogForm()
  // El id se fija al abrir: reintentar un alta que sí se había guardado no la duplica.
  const [id] = useState(() => side?.id ?? crypto.randomUUID())
  const [isNew] = useState(side === null)
  const [name, setName] = useState(side?.name ?? '')
  const [isExtra, setIsExtra] = useState(side?.isExtra ?? false)

  function handleSave() {
    const problem = sideProblem(name, catalog, id)
    if (problem) setError(problem)
    else void submit(() => saveSide({ id, isNew, name: name.trim(), isExtra }))
  }

  return (
    <CatalogForm busy={busy} error={error} onSave={handleSave}
      archive={side ? {
        label: 'Borrar guarnición',
        question: '¿Borrarla del menú? Los pedidos ya hechos no cambian.',
        onConfirm: () => void submit(() => archiveSide(id)),
      } : undefined}>
      <label className="field">
        <span>Nombre</span>
        <input value={name} maxLength={80} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      <label className={chips.chip}>
        <input type="checkbox" checked={isExtra} onChange={(event) => setIsExtra(event.target.checked)} />
        Es una guarnición extra, como el chuño
      </label>
    </CatalogForm>
  )
}
