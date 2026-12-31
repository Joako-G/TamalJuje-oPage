import type { OrderChannel, PaymentMethod } from '@tamal/shared'
import { create } from 'zustand'
import { EMPTY_CUSTOMER, type DraftCustomer, type DraftLine } from '../domain/draftOrder'

export type StaffChannel = Exclude<OrderChannel, 'WEB'>

interface Draft {
  /**
   * Identifica este pedido ante la base. Se mantiene en los reintentos, así un doble
   * toque o un corte de internet no lo duplican, y cambia recién con el pedido siguiente.
   */
  idempotencyKey: string
  lines: DraftLine[]
  customer: DraftCustomer
  channel: StaffChannel
  /** null: queda sin pagar. */
  paymentMethod: PaymentMethod | null
  /**
   * sending: se está enviando. unconfirmed: se envió y no se sabe si se guardó.
   * En los dos casos el pedido no se puede cambiar: ante una clave repetida la base
   * devuelve el pedido original e ignora los cambios.
   */
  delivery: 'editing' | 'sending' | 'unconfirmed'
}

interface DraftStore extends Draft {
  update: (changes: Partial<Omit<Draft, 'idempotencyKey'>>) => void
  /** Vuelve a editar un pedido que se sabe que no se guardó. */
  unlock: () => void
  /** Empieza otro pedido. */
  reset: () => void
  /** Al salir: no deja datos de clientes en el celular, los haya cargado esta ventana u otra. */
  clear: () => void
}

const newDraft = (): Draft => ({
  idempotencyKey: crypto.randomUUID(), lines: [], customer: EMPTY_CUSTOMER, channel: 'MOSTRADOR', paymentMethod: null,
  delivery: 'editing',
})

const STORAGE_KEY = 'tamal-pedido-sin-confirmar'

function readPending(): Draft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Draft | null
    if (!saved?.idempotencyKey || !Array.isArray(saved.lines) || !saved.customer) return null
    return { ...saved, delivery: 'unconfirmed' }
  } catch {
    return null
  }
}

function savePending({ idempotencyKey, lines, customer, channel, paymentMethod, delivery }: Draft) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ idempotencyKey, lines, customer, channel, paymentMethod, delivery }))
  } catch {
    // Sin lugar para guardarlo el pedido se envía igual; solo se pierde la copia.
  }
}

/** Solo borra el propio: otra ventana puede tener el suyo todavía sin confirmar. */
function forgetPending(idempotencyKey: string) {
  if (readPending()?.idempotencyKey === idempotencyKey) localStorage.removeItem(STORAGE_KEY)
}

/**
 * Vive fuera de la pantalla para no perder el pedido al ir a mirar la lista.
 *
 * Desde que se envía y hasta saber si se guardó, también queda en el celular: si el sistema
 * cierra la app, al volver se reintenta con la misma clave y no se duplica. Antes de enviarlo
 * no se guarda, porque dos ventanas compartirían la clave y un pedido taparía al otro.
 */
export const useDraftOrder = create<DraftStore>()((set) => ({
  ...(readPending() ?? newDraft()),
  update: (changes) => set(changes),
  // Con otra clave: si otra ventana llegó a guardar el original, la base no puede confundirlos.
  unlock: () => set({ delivery: 'editing', idempotencyKey: crypto.randomUUID() }),
  reset: () => set(newDraft()),
  clear: () => {
    set(newDraft())
    localStorage.removeItem(STORAGE_KEY)
  },
}))

useDraftOrder.subscribe((draft, previous) => {
  if (draft.delivery !== 'editing') savePending(draft)
  else if (previous.delivery !== 'editing') forgetPending(previous.idempotencyKey)
})
