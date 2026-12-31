/** Roles del personal, de menor a mayor. Cada uno incluye los permisos del anterior. */
export const STAFF_ROLES = ['PEDIDOS', 'CATALOGO', 'ADMIN'] as const

export type StaffRole = (typeof STAFF_ROLES)[number]

/** Refleja private.has_staff_role. Sirve para la interfaz; el permiso lo decide la base. */
export function hasStaffRole(role: StaffRole, minimum: StaffRole): boolean {
  return STAFF_ROLES.indexOf(role) >= STAFF_ROLES.indexOf(minimum)
}
