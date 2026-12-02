import { beforeEach, describe, expect, it } from 'vitest'
import type { IDish } from '../interfaces/IDish'
import { createCartKey, useCartStore } from './useCartStore'
const side = { id: 'side-1', name: 'Arroz', is_available: true }
const dish: IDish = { id: 'dish-1', name: 'Tamal', description: '', price: 1000, enabled: true, image_url: '', menu_day: true, side_selection: 'REQUIRED', max_standard_sides: 2, sides: [side] }
describe('carrito', () => {
  beforeEach(() => { localStorage.clear(); useCartStore.setState({ cart: [], isOpen: false }) })
  it('agrupa la misma variante y suma unidades', () => { useCartStore.getState().addToCart(dish, [side]); useCartStore.getState().addToCart(dish, [side]); expect(useCartStore.getState().getTotalItems()).toBe(2); expect(useCartStore.getState().cart).toHaveLength(1) })
  it('mantiene variantes separadas y calcula preview', () => { useCartStore.getState().addToCart(dish, [side]); useCartStore.getState().addToCart(dish, []); expect(useCartStore.getState().cart).toHaveLength(2); expect(useCartStore.getState().getTotalPrice()).toBe(2000) })
  it('elimina una línea y vacía el carrito', () => { useCartStore.getState().addToCart(dish, [side]); useCartStore.getState().removeFromCart(createCartKey(dish.id, [side])); expect(useCartStore.getState().cart).toEqual([]); useCartStore.getState().addToCart(dish, [side]); useCartStore.getState().clearCart(); expect(useCartStore.getState().cart).toEqual([]) })
})
