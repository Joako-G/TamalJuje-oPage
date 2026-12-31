export interface Side {
  id: string
  name: string
  isAvailable: boolean
  isExtra: boolean
}

export interface Dish {
  id: string
  name: string
  price: number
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
