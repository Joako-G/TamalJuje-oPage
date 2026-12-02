import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ICartItem } from '../interfaces/ICartItem'
import type { IDish } from '../interfaces/IDish'
import type { ISide } from '../service/sidesService'

interface CartState {
  cart: ICartItem[]
  isOpen: boolean
  addToCart: (dish: IDish, selectedSides?: ISide[]) => void
  removeFromCart: (cartKey: string) => void
  updateQuantity: (cartKey: string, amount: number) => void
  clearCart: () => void
  toggleCart: () => void
  getTotalPrice: () => number
  getTotalItems: () => number
}

export function createCartKey(dishId: string, sides: ISide[]): string {
  return `${dishId}::${sides.map((side) => side.id).sort().join('|')}`
}

export function getCartKey(item: ICartItem): string {
  return createCartKey(item.id, item.selectedSides)
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      cart: [], isOpen: false,
      toggleCart: () => set((state) => ({ isOpen: !state.isOpen })),
      addToCart: (dish, selectedSides = dish.sides ?? []) => {
        const key = createCartKey(dish.id, selectedSides)
        const current = get().cart
        const existing = current.some((item) => getCartKey(item) === key)
        set({ cart: existing ? current.map((item) => getCartKey(item) === key ? { ...item, quantity: item.quantity + 1 } : item) : [...current, { ...dish, quantity: 1, selectedSides }] })
      },
      removeFromCart: (key) => set((state) => ({ cart: state.cart.filter((item) => getCartKey(item) !== key) })),
      updateQuantity: (key, amount) => set((state) => ({ cart: state.cart.map((item) => getCartKey(item) === key ? { ...item, quantity: item.quantity + amount } : item).filter((item) => item.quantity > 0) })),
      clearCart: () => set({ cart: [] }),
      getTotalPrice: () => get().cart.reduce((total, item) => total + item.price * item.quantity, 0),
      getTotalItems: () => get().cart.reduce((total, item) => total + item.quantity, 0),
    }),
    { name: 'cart-storage-v3', version: 3, partialize: (state) => ({ cart: state.cart }) },
  ),
)
