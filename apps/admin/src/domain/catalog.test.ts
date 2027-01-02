// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { dishProblem, onlyPrice, parsePrice, sideProblem, type Catalog, type Dish, type DishInput } from './catalog'

const dish: Dish = {
  id: 'tamal', name: 'Tamal', description: '', price: 3000, imageUrl: null, enabled: true, menuDay: true,
  maxSides: 0, allowsExtra: false, defaultSideIds: [],
}
const catalog: Catalog = { dishes: [dish], sides: [{ id: 'papa', name: 'Papa', isAvailable: true, isExtra: false }] }

describe('parsePrice', () => {
  it.each([
    ['4500', 4500], ['4.500', 4500], ['$ 12.500', 12500], ['4500,50', 4500.5], ['1.234.567,5', 1234567.5],
  ])('"%s" es %d', (text, price) => expect(parsePrice(text)).toBe(price))

  it.each(['', '0', '-5', 'gratis', '4.5', '4500.50', '4,500', '100000000'])('"%s" no es un precio', (text) => {
    expect(parsePrice(text)).toBeNull()
  })
})

it('al escribir el precio descarta letras y signos', () => {
  expect(onlyPrice('$ 4.500,50abc-')).toBe('4.500,50')
})

describe('dishProblem', () => {
  const input = (changes: Partial<DishInput> = {}): DishInput => ({
    name: 'Picante', description: '', price: 5000, maxSides: 2, allowsExtra: false, sideIds: ['papa'], ...changes,
  })

  it('acepta un plato completo, con o sin guarniciones', () => {
    expect(dishProblem(input(), catalog, 'nuevo')).toBeNull()
    expect(dishProblem(input({ maxSides: 0, sideIds: [] }), catalog, 'nuevo')).toBeNull()
  })

  it('exige nombre, precio y una guarnición marcada si el plato lleva', () => {
    expect(dishProblem(input({ name: ' ' }), catalog, 'nuevo')).toMatch(/nombre/)
    expect(dishProblem(input({ name: '123' }), catalog, 'nuevo')).toMatch(/letras/)
    expect(dishProblem(input({ price: null }), catalog, 'nuevo')).toMatch(/precio/)
    expect(dishProblem(input({ sideIds: [] }), catalog, 'nuevo')).toMatch(/guarnición/)
  })

  it('no repite el nombre de otro plato, pero sí conserva el propio', () => {
    expect(dishProblem(input({ name: ' tamal ' }), catalog, 'nuevo')).toMatch(/Ya hay/)
    expect(dishProblem(input({ name: 'Tamal' }), catalog, 'tamal')).toBeNull()
  })
})

it('sideProblem exige un nombre que no esté usado', () => {
  expect(sideProblem('', catalog, 'nueva')).toMatch(/nombre/)
  expect(sideProblem('--', catalog, 'nueva')).toMatch(/letras/)
  expect(sideProblem('PAPA', catalog, 'nueva')).toMatch(/Ya hay/)
  expect(sideProblem('Papa', catalog, 'papa')).toBeNull()
  expect(sideProblem('Arroz', catalog, 'nueva')).toBeNull()
})
