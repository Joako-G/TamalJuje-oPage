import { normalizeArgentineMobilePhone } from '@tamal/shared'
import type { Dish, Side } from './catalog'

// Los mismos límites que aplica private.create_order.
export const MAX_QUANTITY = 50
const MAX_LINES = 30
const MIN_NAME_LENGTH = 2

export interface DraftLine {
  key: string
  /** El ítem que ya estaba en el pedido que se edita: conserva su precio y sus guarniciones. */
  itemId?: string
  dishId: string
  dishName: string
  unitPrice: number
  quantity: number
  sides: Side[]
  extra: Side | null
}

export interface DraftCustomer {
  name: string
  lastname: string
  phone: string
  notes: string
}

export const EMPTY_CUSTOMER: DraftCustomer = { name: '', lastname: '', phone: '', notes: '' }

export function sellableDishes(dishes: Dish[]): Dish[] {
  return dishes.filter((dish) => dish.enabled && dish.menuDay)
}

export function standardSides(sides: Side[]): Side[] {
  return sides.filter((side) => side.isAvailable && !side.isExtra)
}

export function extraSides(sides: Side[]): Side[] {
  return sides.filter((side) => side.isAvailable && side.isExtra)
}

export function initialSides(dish: Dish, sides: Side[]): string[] {
  const available = new Set(standardSides(sides).map((side) => side.id))
  return dish.defaultSideIds.filter((id) => available.has(id)).slice(0, dish.maxSides)
}

export function toggleSide(selected: string[], sideId: string, max: number): string[] {
  if (selected.includes(sideId)) return selected.filter((id) => id !== sideId)
  return selected.length < max ? [...selected, sideId] : selected
}

export function addLine(lines: DraftLine[], dish: Dish, sides: Side[], extra: Side | null): DraftLine[] {
  const key = [dish.id, ...sides.map((side) => side.id).toSorted(), extra ? `extra:${extra.id}` : ''].join('|')
  if (lines.some((line) => line.key === key)) return changeQuantity(lines, key, 1)
  return [...lines, { key, dishId: dish.id, dishName: dish.name, unitPrice: dish.price, quantity: 1, sides, extra }]
}

export function changeQuantity(lines: DraftLine[], key: string, delta: number): DraftLine[] {
  return lines
    .map((line) => (line.key === key ? { ...line, quantity: Math.min(line.quantity + delta, MAX_QUANTITY) } : line))
    .filter((line) => line.quantity > 0)
}

/** Total estimado para la pantalla. El que se cobra lo calcula la base. */
export function draftTotal(lines: DraftLine[]): number {
  return lines.reduce((total, line) => total + line.unitPrice * line.quantity, 0)
}

export function toOrderItems(lines: DraftLine[]) {
  return lines.map((line) => (line.itemId ? { id: line.itemId, quantity: line.quantity } : {
    dish_id: line.dishId,
    quantity: line.quantity,
    side_ids: line.sides.map((side) => side.id),
    extra_side_id: line.extra?.id ?? null,
  }))
}

/** Lo que se puede escribir en cada campo. El resto se descarta al tipear o pegar. */
export function onlyPhone(text: string): string {
  return text.replace(/[^\d+()\s-]/g, '')
}

export function onlyPersonName(text: string): string {
  return text.replace(/[^\p{L}\p{M}'’ .-]/gu, '')
}

function personNameProblem(text: string, field: 'nombre' | 'apellido'): string | undefined {
  const name = text.trim()
  if (name.length < MIN_NAME_LENGTH) return `Completar el ${field} del cliente.`
  if (onlyPersonName(name) !== name || !/\p{L}/u.test(name)) return `El ${field} lleva solo letras.`
}

function phoneProblem(text: string): string | undefined {
  if (!text.trim()) return undefined
  if (onlyPhone(text) !== text) return 'El teléfono lleva solo números.'
  if (!normalizeArgentineMobilePhone(text)) return 'Revisar el teléfono: van 10 dígitos con el código de área.'
}

/** Qué está mal en cada campo. Vacío si está todo bien. */
export function customerErrors(customer: DraftCustomer): { name?: string; lastname?: string; phone?: string } {
  return {
    name: personNameProblem(customer.name, 'nombre'),
    lastname: personNameProblem(customer.lastname, 'apellido'),
    phone: phoneProblem(customer.phone),
  }
}

/** Anticipa lo que la base va a rechazar. Devuelve null si el pedido se puede enviar. */
export function draftProblem(lines: DraftLine[], customer: DraftCustomer): string | null {
  if (lines.length === 0) return 'Agregar al menos un plato.'
  if (lines.length > MAX_LINES) return `Un pedido lleva hasta ${MAX_LINES} platos distintos.`
  const { name, lastname, phone } = customerErrors(customer)
  return name ?? lastname ?? phone ?? null
}
