// Códigos con los que las RPC rechazan una acción. Sus mensajes ya están en español y
// escritos para el personal, así que se muestran tal cual.
const BUSINESS_CODES = new Set(['22023', '42501', '55006', 'P0002'])

/**
 * Si la base o PostgREST contestaron con un código, la operación se deshizo entera. Sin
 * código (corte, tiempo agotado, error del proxy) no se sabe si llegó a guardarse.
 */
export function isServerRejection(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error
    && /^([0-9A-Z]{5}|PGRST\w+)$/.test(String(error.code))
}

/**
 * Al reintentar un envío dudoso, un rechazo de permisos o de sesión no dice nada del
 * primero. El de negocio sí: la base busca la clave del pedido antes de validarlo.
 */
export function confirmsNotSaved(error: unknown, isRetry: boolean): boolean {
  return isServerRejection(error) && (!isRetry || (error as { code: unknown }).code === '22023')
}

export function errorMessage(error: unknown, fallback: string): string {
  if (typeof error !== 'object' || error === null) return fallback
  const code = 'code' in error ? String(error.code) : ''
  const message = 'message' in error ? String(error.message) : ''
  if (BUSINESS_CODES.has(code) && message) return message
  // "Load failed" es el texto de Safari. AbortError: se cumplió el tiempo límite.
  if (/fetch|network|load failed|AbortError/i.test(message)) return 'Sin conexión. Revisar internet y volver a intentar.'
  return fallback
}
