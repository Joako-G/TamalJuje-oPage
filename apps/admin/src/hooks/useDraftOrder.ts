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
}

interface DraftStore extends Draft {
  update: (changes: Partial<Omit<Draft, 'idempotencyKey'>>) => void
  reset: () => void
}

const newDraft = (): Draft => ({
  idempotencyKey: crypto.randomUUID(), lines: [], customer: EMPTY_CUSTOMER, channel: 'MOSTRADOR', paymentMethod: null,
})

/** Vive fuera de la pantalla para no perder el pedido al ir a mirar la lista. */
export const useDraftOrder = create<DraftStore>((set) => ({
  ...newDraft(),
  update: (changes) => set(changes),
  reset: () => set(newDraft()),
}))
