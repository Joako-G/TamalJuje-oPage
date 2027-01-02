// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { Dish, Side } from './catalog'
import {
  addLine, changeQuantity, draftProblem, draftTotal, EMPTY_CUSTOMER, initialSides, onlyPersonName, onlyPhone, sellableDishes, toOrderItems, toggleSide,
  type DraftLine,
} from './draftOrder'

const side = (id: string, changes: Partial<Side> = {}): Side => ({ id, name: id, isAvailable: true, isExtra: false, ...changes })
const dish = (changes: Partial<Dish> = {}): Dish => ({
  id: 'picante', name: 'Picante', description: '', price: 5000, imageUrl: null, enabled: true, menuDay: true, maxSides: 2, allowsExtra: true,
  defaultSideIds: ['arroz', 'papa'], ...changes,
})
const arroz = side('arroz')
const papa = side('papa')
const chuño = side('chuño', { isExtra: true })

describe('platos que se pueden vender', () => {
  it('solo los activos y en el menú del día', () => {
    const dishes = [dish(), dish({ id: 'b', enabled: false }), dish({ id: 'c', menuDay: false })]
    expect(sellableDishes(dishes).map(({ id }) => id)).toEqual(['picante'])
  })
})

describe('guarniciones', () => {
  it('preselecciona las de por defecto que están disponibles', () => {
    expect(initialSides(dish(), [arroz, side('papa', { isAvailable: false })])).toEqual(['arroz'])
  })

  it('no preselecciona más de las que admite el plato', () => {
    expect(initialSides(dish({ maxSides: 1 }), [arroz, papa])).toEqual(['arroz'])
  })

  it('no preselecciona una guarnición extra como común', () => {
    expect(initialSides(dish({ defaultSideIds: ['chuño'] }), [chuño])).toEqual([])
  })

  it('marca, desmarca y no pasa del máximo', () => {
    expect(toggleSide(['arroz'], 'papa', 2)).toEqual(['arroz', 'papa'])
    expect(toggleSide(['arroz', 'papa'], 'arroz', 2)).toEqual(['papa'])
    expect(toggleSide(['arroz', 'papa'], 'pure', 2)).toEqual(['arroz', 'papa'])
  })
})

describe('líneas del pedido', () => {
  it('suma cantidad si se repite el mismo plato con las mismas guarniciones', () => {
    const once = addLine([], dish(), [arroz, papa], null)
    const twice = addLine(once, dish(), [papa, arroz], null)
    expect(twice).toHaveLength(1)
    expect(twice[0].quantity).toBe(2)
  })

  it('separa el mismo plato con otras guarniciones o con extra', () => {
    let lines = addLine([], dish(), [arroz], null)
    lines = addLine(lines, dish(), [papa], null)
    lines = addLine(lines, dish(), [arroz], chuño)
    expect(lines).toHaveLength(3)
  })

  it('quita la línea al llegar a cero y no pasa de 50', () => {
    const lines = addLine([], dish(), [arroz], null)
    expect(changeQuantity(lines, lines[0].key, -1)).toEqual([])
    const full: DraftLine[] = [{ ...lines[0], quantity: 50 }]
    expect(changeQuantity(full, lines[0].key, 1)[0].quantity).toBe(50)
  })

  it('calcula el total estimado', () => {
    const lines = changeQuantity(addLine([], dish(), [arroz], chuño), addLine([], dish(), [arroz], chuño)[0].key, 1)
    expect(draftTotal(lines)).toBe(10000)
  })

  it('manda a la base ids y cantidades, nunca precios', () => {
    expect(toOrderItems(addLine([], dish(), [arroz, papa], chuño))).toEqual([
      { dish_id: 'picante', quantity: 1, side_ids: ['arroz', 'papa'], extra_side_id: 'chuño' },
    ])
  })
})

describe('validación previa', () => {
  const lines = addLine([], dish(), [arroz], null)
  const customer = { ...EMPTY_CUSTOMER, name: 'Ana', lastname: 'Paz' }

  it('acepta un pedido completo, con o sin teléfono', () => {
    expect(draftProblem(lines, customer)).toBeNull()
    expect(draftProblem(lines, { ...customer, phone: '388 555 1234' })).toBeNull()
  })

  it('acepta nombres reales', () => {
    for (const name of ['María José', 'Ñusta', "D'Angelo", 'Gómez-Paz', 'Agüero', 'Ma. Luz']) {
      expect(draftProblem(lines, { ...customer, name, lastname: name })).toBeNull()
    }
  })

  it('al escribir descarta lo que no va en cada campo', () => {
    expect(onlyPhone('dsadas +54 (388) 555-1234x')).toBe(' +54 (388) 555-1234')
    expect(onlyPersonName('Ana3 Lucía;<>')).toBe('Ana Lucía')
  })

  it.each([
    ['sin platos', [], customer, /al menos un plato/],
    ['sin nombre', lines, { ...customer, name: ' A ' }, /nombre/],
    ['sin apellido', lines, { ...customer, lastname: '' }, /apellido/],
    ['con números en el nombre', lines, { ...customer, name: 'Ana2' }, /nombre.*letras/],
    ['con símbolos en el apellido', lines, { ...customer, lastname: "Paz'; --<b>" }, /apellido.*letras/],
    ['con un nombre sin letras', lines, { ...customer, name: '--' }, /nombre.*letras/],
    ['con letras en el teléfono', lines, { ...customer, phone: '388abc5551234' }, /teléfono.*números/],
    ['con más de 30 platos distintos', Array.from({ length: 31 }, () => lines[0]), customer, /30/],
    ['con teléfono incompleto', lines, { ...customer, phone: '123' }, /teléfono/],
  ])('rechaza un pedido %s', (_caso, draftLines, draftCustomer, message) => {
    expect(draftProblem(draftLines, draftCustomer)).toMatch(message)
  })
})
