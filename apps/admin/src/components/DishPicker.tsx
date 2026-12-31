import { useState } from 'react'
import type { Dish, Side } from '../domain/catalog'
import { extraSides, initialSides, standardSides, toggleSide } from '../domain/draftOrder'
import { formatMoney } from '../lib/format'
import styles from './DishPicker.module.css'

interface Props {
  dish: Dish
  sides: Side[]
  onAdd: (sides: Side[], extra: Side | null) => void
}

export function DishPicker({ dish, sides, onAdd }: Props) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [extraId, setExtraId] = useState<string | null>(null)

  const options = standardSides(sides)
  const extras = dish.allowsExtra ? extraSides(sides) : []
  const needsSides = dish.maxSides > 0
  const soldOut = needsSides && options.length === 0
  // Una guarnición elegida puede agotarse con el plato abierto.
  const chosen = options.filter((side) => selected.includes(side.id))

  function handleMain() {
    if (!needsSides && extras.length === 0) {
      onAdd([], null)
      return
    }
    setSelected(initialSides(dish, sides))
    setExtraId(null)
    setOpen(!open)
  }

  function handleAdd() {
    onAdd(chosen, extras.find((side) => side.id === extraId) ?? null)
    setOpen(false)
  }

  return (
    <li className={styles.dish}>
      <div className={styles.head}>
        <div>
          <h3>{dish.name}</h3>
          <p className="muted">{soldOut ? 'Sin guarniciones disponibles' : formatMoney(dish.price)}</p>
        </div>
        <button className="button" type="button" disabled={soldOut} aria-expanded={needsSides ? open : undefined}
          aria-label={`${open ? 'Cerrar' : 'Agregar'} ${dish.name}`} onClick={handleMain}>
          {open ? 'Cerrar' : 'Agregar'}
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
