import type { ICartItem } from '../interfaces/ICartItem'
export interface ReservationForm { customerName: string; customerLastname: string; phoneE164: string; whatsappConsent: boolean; notes: string }
export interface OfficialOrder { id: string; order_number: number; status: string; payment_status: string; source: 'WEB' | 'MOBILE'; total: number; items: Array<{ id: string; dish_id: string; dish_name: string; quantity: number; unit_price: number; subtotal: number }> }
export function toReservationItems(cart: ICartItem[]) { return cart.map((item) => ({ dish_id: item.id, quantity: item.quantity, side_ids: item.selectedSides.map((side) => side.id) })) }
