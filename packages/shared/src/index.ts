// Punto de entrada del paquete compartido.
// Acá se re-exporta todo lo que necesitan la web pública y el panel de administración.

export type { Database, Json } from './database.generated'
export { STAFF_ROLES, hasStaffRole, type StaffRole } from './staff'
