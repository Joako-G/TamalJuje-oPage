import { useEffect, useState, type ChangeEvent } from 'react'
import { useParams } from 'react-router-dom'
import { CatalogForm } from '../components/CatalogForm'
import { CatalogLoader, MissingItem } from '../components/CatalogLoader'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { TextField } from '../components/TextField'
import { dishErrors, dishProblem, formatPriceInput, onlyPrice, parsePrice, type Catalog, type Dish, type DishInput } from '../domain/catalog'
import { toggleSide } from '../domain/draftOrder'
import { useCatalogForm } from '../hooks/useCatalogForm'
import { resizePhoto } from '../lib/photo'
import { archiveDish, saveDish } from '../services/catalogService'
import chips from '../components/DishPicker.module.css'
import styles from './CatalogPage.module.css'

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

const SIDE_COUNTS = [
  { value: '0', label: 'No lleva' },
  { value: '1', label: 'Una' },
  { value: '2', label: 'Hasta dos' },
] as const

type SideCount = (typeof SIDE_COUNTS)[number]['value']

export function DishFormPage() {
  const { id } = useParams()
  return (
    <div className={styles.page}>
      <h1>{id ? 'Editar plato' : 'Nuevo plato'}</h1>
      <CatalogLoader>
        {(catalog) => {
          const dish = catalog.dishes.find((item) => item.id === id) ?? null
          if (id && !dish) return <MissingItem message="Este plato ya no está en el menú." />
          return <DishForm catalog={catalog} dish={dish} />
        }}
      </CatalogLoader>
    </div>
  )
}

function DishForm({ catalog, dish }: { catalog: Catalog; dish: Dish | null }) {
  const { busy, error, setError, submit } = useCatalogForm()
  // El id se fija al abrir: reintentar un alta que sí se había guardado no la duplica.
  const [id] = useState(() => dish?.id ?? crypto.randomUUID())
  const [isNew] = useState(dish === null)
  const [name, setName] = useState(dish?.name ?? '')
  const [description, setDescription] = useState(dish?.description ?? '')
  const [price, setPrice] = useState(dish ? formatPriceInput(dish.price) : '')
  const [sideCount, setSideCount] = useState<SideCount>(dish ? (String(dish.maxSides) as SideCount) : '2')
  const [marked, setMarked] = useState(dish?.defaultSideIds ?? [])
  const [allowsExtra, setAllowsExtra] = useState(dish?.allowsExtra ?? false)
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null)

  const photoUrl = photo?.url
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl) }, [photoUrl])

  const maxSides = Number(sideCount)
  const options = catalog.sides.filter((side) => !side.isExtra)
  // La web agrega al pedido todas las marcadas, así que nunca pueden ser más que el máximo.
  const sideIds = options.filter((side) => marked.includes(side.id)).map((side) => side.id).slice(0, maxSides)
  const image = photoUrl ?? dish?.imageUrl

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    // El filtro del selector de archivos se puede saltear.
    if (!PHOTO_TYPES.includes(file.type)) {
      event.target.value = ''
      setError('La foto tiene que ser JPG, PNG o WebP.')
      return
    }
    setError(null)
    try {
      const blob = await resizePhoto(file)
      setPhoto({ blob, url: URL.createObjectURL(blob) })
    } catch {
      setError('No se pudo leer la foto. Probar con otra.')
    }
  }

  const input: DishInput = {
    name: name.trim(), description: description.trim(), price: parsePrice(price), maxSides, allowsExtra, sideIds,
  }
  const errors = dishErrors(input, catalog, id)
  const rejected = error !== null

  function handleSave() {
    const problem = dishProblem(input, catalog, id)
    if (problem) setError(problem)
    else void submit(() => saveDish({ id, isNew, input, photo: photo?.blob ?? null }))
  }

  return (
    <CatalogForm busy={busy} error={error} onSave={handleSave}
      archive={dish ? {
        label: 'Borrar plato',
        question: '¿Borrarlo del menú? Los pedidos ya hechos no cambian.',
        onConfirm: () => void submit(() => archiveDish(id)),
      } : undefined}>
      <TextField label="Nombre" value={name} maxLength={80} error={errors.name} showError={rejected} onChange={setName} />
      <TextField label="Descripción" rows={3} value={description} maxLength={400} onChange={setDescription} />
      <TextField label="Precio" inputMode="decimal" value={price} maxLength={14} clean={onlyPrice}
        error={errors.price} showError={rejected} onChange={setPrice} />
      {image && <img className={styles.photo} src={image} alt="Foto del plato" />}
      <label className="field">
        <span>Foto</span>
        <input type="file" accept={PHOTO_TYPES.join(',')} onChange={(event) => void handlePhoto(event)} />
      </label>
      <ChoiceGroup legend="¿Cuántas guarniciones lleva?" options={[...SIDE_COUNTS]} value={sideCount} onChange={setSideCount} />
      {maxSides > 0 && (
        <fieldset className={chips.group}>
          <legend>Guarniciones que vienen marcadas. El cliente las puede cambiar.</legend>
          {options.map((side) => {
            const checked = sideIds.includes(side.id)
            return (
              <label key={side.id} className={chips.chip}>
                <input type="checkbox" checked={checked} disabled={!checked && sideIds.length >= maxSides}
                  onChange={() => setMarked(toggleSide(sideIds, side.id, maxSides))} />
                {side.name}
              </label>
            )
          })}
        </fieldset>
      )}
      <label className={chips.chip}>
        <input type="checkbox" checked={allowsExtra} onChange={(event) => setAllowsExtra(event.target.checked)} />
        Se le puede agregar una guarnición extra
      </label>
      {isNew && <p className="muted">Se guarda fuera del menú de hoy. Para venderlo, activarlo en el listado.</p>}
    </CatalogForm>
  )
}
