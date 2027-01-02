import { useEffect, useRef, useState } from 'react'
import type { Dish, Side } from '../domain/catalog'
import { extraSides, initialSides, standardSides, toggleSide } from '../domain/draftOrder'
import { formatMoney } from '../lib/format'
import { DishPhoto } from './DishPhoto'
import { Icon } from './Icon'
import styles from './DishPicker.module.css'

interface Props {
  dish: Dish
  sides: Side[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdd: (sides: Side[], extra: Side | null) => void
}

export function DishPicker({ dish, sides, open, onOpenChange, onAdd }: Props) {
  const [selected, setSelected] = useState<string[]>([])
  const [extraId, setExtraId] = useState<string | null>(null)

  const cardRef = useRef<HTMLLIElement>(null)
  useEffect(() => {
    // Al abrirse pasa a ocupar la fila entera y puede quedar fuera de la vista.
    if (open) cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [open])

  const options = standardSides(sides)
  const extras = dish.allowsExtra ? extraSides(sides) : []
  const needsSides = dish.maxSides > 0
  const soldOut = needsSides && options.length === 0
  // Una guarnición elegida puede agotarse con el plato abierto.
  const chosen = options.filter((side) => selected.includes(side.id))

  function handleMain() {
    if (!needsSides && extras.length === 0) {
      onAdd([], null)
      onOpenChange(false)
      return
    }
    setSelected(initialSides(dish, sides))
    setExtraId(null)
    onOpenChange(!open)
  }

  function handleAdd() {
    onAdd(chosen, extras.find((side) => side.id === extraId) ?? null)
    onOpenChange(false)
  }

  return (
    <li ref={cardRef} className={open ? `${styles.dish} ${styles.open}` : styles.dish}>
      <div className={styles.head}>
        <DishPhoto url={dish.imageUrl} className={styles.photo} />
        <div className={styles.info}>
          <h3>{dish.name}</h3>
          <p className={soldOut ? 'muted' : styles.price}>{soldOut ? 'Sin guarniciones disponibles' : formatMoney(dish.price)}</p>
        </div>
        <button className={open ? 'button' : 'button button-primary'} type="button" disabled={soldOut} aria-expanded={needsSides ? open : undefined}
          aria-label={`${open ? 'Cerrar' : 'Agregar'} ${dish.name}`} onClick={handleMain}>
          {!open && <Icon name="plus" size={18} />}{open ? 'Cerrar' : 'Agregar'}
        </button>
      </div>

      {open && (
        <div className={styles.options}>
          {needsSides && (
            <fieldset className={styles.group}>
              <legend>{dish.maxSides === 1 ? 'Elegir 1 guarnición' : `Elegir 1 o ${dish.maxSides} guarniciones`}</legend>
              {options.map((side) => {
                const checked = selected.includes(side.id)
                return (
                  <label key={side.id} className={styles.chip}>
                    <input type="checkbox" checked={checked} disabled={!checked && chosen.length >= dish.maxSides}
                      onChange={() => setSelected(toggleSide(chosen.map(({ id }) => id), side.id, dish.maxSides))} />
                    {side.name}
                  </label>
                )
              })}
            </fieldset>
          )}
          {extras.length > 0 && (
            <fieldset className={styles.group}>
              <legend>Extra</legend>
              {extras.map((side) => (
                <label key={side.id} className={styles.chip}>
                  <input type="checkbox" checked={extraId === side.id}
                    onChange={() => setExtraId(extraId === side.id ? null : side.id)} />
                  {side.name}
                </label>
              ))}
            </fieldset>
          )}
          <button className="button button-primary" type="button" disabled={needsSides && chosen.length === 0} onClick={handleAdd}>
            Agregar al pedido
          </button>
        </div>
      )}
    </li>
  )
}
