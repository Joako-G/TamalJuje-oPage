import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BUSINESS } from '../config/business'
import { normalizeArgentineMobilePhone } from '../domain/phone'
import type { OfficialOrder } from '../domain/reservation'
import { createWebReservation } from '../service/reservationService'
import { useCartStore } from '../store/useCartStore'
import styles from './CheckoutPage.module.css'

export function CheckoutPage() {
  const { cart, getTotalPrice, clearCart } = useCartStore()
  const idempotencyKey = useRef(crypto.randomUUID())
  const [form, setForm] = useState({ name: '', lastname: '', phone: '', notes: '', consent: false })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [order, setOrder] = useState<OfficialOrder | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const phone = normalizeArgentineMobilePhone(form.phone)
    if (!phone) return setError('Ingresá un celular argentino válido con código de área.')
    if (!form.consent) return setError('Necesitamos tu autorización para contactarte por este pedido.')
    if (cart.length === 0) return setError('Tu carrito está vacío.')
    setPending(true); setError(null)
    try {
      const created = await createWebReservation({ customerName: form.name, customerLastname: form.lastname, phoneE164: phone, whatsappConsent: form.consent, notes: form.notes }, cart, idempotencyKey.current)
      setOrder(created); clearCart()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos registrar la reserva.') }
    finally { setPending(false) }
  }

  if (order) {
    const message = encodeURIComponent(`Hola, realicé la reserva #${order.order_number} por $${Number(order.total).toLocaleString(BUSINESS.locale)}. Quedo a la espera de confirmación.`)
    return <section className={styles.page} aria-live="polite"><div className={styles.card}><h1>Reserva recibida</h1><p className={styles.success}>Tu reserva #{order.order_number} quedó pendiente de confirmación. Total oficial: ${Number(order.total).toLocaleString(BUSINESS.locale)}.</p><p>Para confirmar manualmente con el negocio, enviá el mensaje preparado por WhatsApp.</p><div className={styles.actions}><a className={styles.button} href={`https://wa.me/${BUSINESS.whatsappNumber}?text=${message}`} target="_blank" rel="noreferrer">Confirmar por WhatsApp</a><Link className={`${styles.button} ${styles.secondary}`} to="/menu">Volver al menú</Link></div></div></section>
  }

  return <section className={styles.page}><h1>Finalizar reserva</h1><p>El negocio confirmará manualmente tu pedido. El importe visible es una referencia hasta que el servidor lo valide.</p><div className={styles.card}>
    <div className={styles.summary}>{cart.map((item) => <div className={styles.summaryLine} key={`${item.id}-${item.selectedSides.map(s => s.id).join('-')}`}><span>{item.quantity} × {item.name}</span><span>${(item.quantity * item.price).toLocaleString(BUSINESS.locale)}</span></div>)}</div>
    <p className={styles.preview}>Total estimado: <strong>${getTotalPrice().toLocaleString(BUSINESS.locale)}</strong></p>
    {cart.length === 0 ? <p>Tu carrito está vacío. <Link to="/menu">Elegir platos</Link></p> : <form className={styles.form} onSubmit={submit}>
      <div className={styles.row}><label className={styles.field}>Nombre<input required minLength={2} maxLength={80} autoComplete="given-name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label><label className={styles.field}>Apellido<input required minLength={2} maxLength={80} autoComplete="family-name" value={form.lastname} onChange={e => setForm({ ...form, lastname: e.target.value })} /></label></div>
      <label className={styles.field}>Celular con código de área<input required inputMode="tel" autoComplete="tel" placeholder="388 555 1234" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></label>
      <label className={styles.field}>Notas opcionales<textarea maxLength={500} rows={3} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></label>
      <label className={styles.consent}><input type="checkbox" checked={form.consent} onChange={e => setForm({ ...form, consent: e.target.checked })} /><span>Autorizo al negocio a contactarme por WhatsApp únicamente sobre esta reserva.</span></label>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <button className={styles.button} disabled={pending} type="submit">{pending ? 'Registrando…' : 'Registrar reserva'}</button>
    </form>}
  </div></section>
}
