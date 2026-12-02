import { supabase } from '../lib/supabase'
import type { ICartItem } from '../interfaces/ICartItem'
import type { OfficialOrder, ReservationForm } from '../domain/reservation'
import { toReservationItems } from '../domain/reservation'
export async function createWebReservation(form: ReservationForm, cart: ICartItem[], idempotencyKey: string): Promise<OfficialOrder> {
  const { data, error } = await supabase.functions.invoke<{ order: OfficialOrder }>('create-web-reservation', { body: { idempotency_key: idempotencyKey, customer_name: form.customerName.trim(), customer_lastname: form.customerLastname.trim(), customer_phone_e164: form.phoneE164, whatsapp_consent: form.whatsappConsent, notes: form.notes.trim(), items: toReservationItems(cart) } })
  if (error) throw new Error(error.message || 'No pudimos registrar la reserva')
  if (!data?.order) throw new Error('El servidor no devolvió el pedido creado')
  return data.order
}
