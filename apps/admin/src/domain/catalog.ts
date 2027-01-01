export interface Side {
  id: string
  name: string
  isAvailable: boolean
  isExtra: boolean
}

export interface Dish {
  id: string
  name: string
  description: string
  price: number
  imageUrl: string | null
  enabled: boolean
  menuDay: boolean
  /** Cuántas guarniciones comunes admite. Cero si el plato no lleva. */
  maxSides: number
  allowsExtra: boolean
  defaultSideIds: string[]
}

export interface Catalog {
  dishes: Dish[]
  sides: Side[]
}

export interface DishInput {
  name: string
  description: string
  /** Nulo si lo escrito no es un precio. */
  price: number | null
  maxSides: number
  allowsExtra: boolean
  /** Las que vienen marcadas. */
  sideIds: string[]
}

const MIN_NAME_LENGTH = 2
// dishes.price es numeric(10,2).
const PRICE_LIMIT = 100_000_000

/**
 * El punto separa miles y la coma decimales. Un punto en otro lugar se rechaza en vez de
 * adivinar: entre "4.5" y "4.500" hay mil veces de diferencia.
 */
export function parsePrice(text: string): number | null {
  const clean = text.replace(/[$\s]/g, '')
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(clean)) return null
  const price = Number(clean.replaceAll('.', '').replace(',', '.'))
  return price > 0 && price < PRICE_LIMIT ? price : null
}

export function formatPriceInput(price: number): string {
  return String(price).replace('.', ',')
}

function nameProblem(name: string, items: { id: string; name: string }[], id: string): string | null {
  const normalize = (value: string) => value.trim().toLocaleLowerCase('es')
  if (name.trim().length < MIN_NAME_LENGTH) return 'Completar el nombre.'
  const repeated = items.find((item) => item.id !== id && normalize(item.name) === normalize(name))
  return repeated ? `Ya hay otro con el nombre "${repeated.name}".` : null
}

export function dishProblem(input: DishInput, catalog: Catalog, id: string): string | null {
  const problem = nameProblem(input.name, catalog.dishes, id)
  if (problem) return problem
  if (input.price === null) return 'Revisar el precio. Por ejemplo: 4500 o 4.500.'
  // Sin ninguna marcada, "Agregar al carrito" de la web no tiene qué agregar.
  if (input.maxSides > 0 && input.sideIds.length === 0) return 'Marcar al menos una guarnición.'
  return null
}

export function sideProblem(name: string, catalog: Catalog, id: string): string | null {
  return nameProblem(name, catalog.sides, id)
}
