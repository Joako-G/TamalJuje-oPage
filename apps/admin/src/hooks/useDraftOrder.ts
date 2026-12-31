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

/** Una entrada por pedido: dos ventanas pueden tener cada una el suyo sin confirmar. */
const STORAGE_PREFIX = 'tamal-pedido-sin-confirmar:'

type PendingDraft = Omit<Draft, 'delivery'> & { savedAt: number }

const pendingKeys = () => Object.keys(localStorage).filter((key) => key.startsWith(STORAGE_PREFIX))

function parsePending(key: string): PendingDraft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as PendingDraft | null
    return saved?.idempotencyKey && Array.isArray(saved.lines) && saved.customer ? saved : null
  } catch {
    return null
  }
}

/** El más viejo primero; si hay otro, aparece la próxima vez que se abra la app. */
function readPending(): Draft | null {
  const [oldest] = pendingKeys().map(parsePending).filter((saved) => saved !== null)
    .sort((a, b) => a.savedAt - b.savedAt)
  if (!oldest) return null
  const { idempotencyKey, lines, customer, channel, paymentMethod } = oldest
  return { idempotencyKey, lines, customer, channel, paymentMethod, delivery: 'unconfirmed' }
}

function savePending({ idempotencyKey, lines, customer, channel, paymentMethod }: Draft) {
  const pending: PendingDraft = { idempotencyKey, lines, customer, channel, paymentMethod, savedAt: Date.now() }
  try {
    localStorage.setItem(STORAGE_PREFIX + idempotencyKey, JSON.stringify(pending))
  } catch {
    // Sin lugar para guardarlo el pedido se envía igual; solo se pierde la copia.
  }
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
    pendingKeys().forEach((key) => localStorage.removeItem(key))
  },
}))

useDraftOrder.subscribe((draft, previous) => {
  if (draft.delivery !== 'editing') savePending(draft)
  else if (previous.delivery !== 'editing') localStorage.removeItem(STORAGE_PREFIX + previous.idempotencyKey)
})
