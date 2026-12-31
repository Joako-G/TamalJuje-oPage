export type OrderStatus =
  | 'PENDIENTE_CONFIRMACION' | 'CONFIRMADO' | 'EN_PREPARACION' | 'LISTO'
  | 'ENTREGADO' | 'CANCELADO' | 'RECHAZADO' | 'EXPIRADO'

export type PaymentStatus = 'PENDIENTE' | 'PAGADO' | 'ANULADO'
export type PaymentMethod = 'EFECTIVO' | 'TRANSFERENCIA' | 'MERCADOPAGO'
export type OrderChannel = 'MOSTRADOR' | 'WHATSAPP' | 'WEB'

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDIENTE_CONFIRMACION: 'Por confirmar',
  CONFIRMADO: 'Por preparar',
  EN_PREPARACION: 'En preparación',
  LISTO: 'Listo',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
  RECHAZADO: 'Rechazado',
  EXPIRADO: 'Vencido',
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDIENTE: 'Sin pagar',
  PAGADO: 'Pagado',
  ANULADO: 'Pago anulado',
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  MERCADOPAGO: 'Mercado Pago',
}

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  MOSTRADOR: 'Mostrador',
  WHATSAPP: 'WhatsApp',
  WEB: 'Web',
}
