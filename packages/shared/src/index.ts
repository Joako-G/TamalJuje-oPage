// Punto de entrada del paquete compartido.
// Acá se re-exporta todo lo que necesitan la web pública y el panel de administración.

export type { Database, Json } from './database.generated'
export { STAFF_ROLES, hasStaffRole, type StaffRole } from './staff'
export {
  ORDER_CHANNEL_LABELS, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS,
  type OrderChannel, type OrderStatus, type PaymentMethod, type PaymentStatus,
} from './order'
export { normalizeArgentineMobilePhone } from './phone'
