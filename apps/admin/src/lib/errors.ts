// Códigos con los que las RPC rechazan una acción. Sus mensajes ya están en español y
// escritos para el personal, así que se muestran tal cual.
const BUSINESS_CODES = new Set(['22023', '42501', '55006', 'P0002'])

export function errorMessage(error: unknown, fallback: string): string {
  if (typeof error !== 'object' || error === null) return fallback
  const code = 'code' in error ? String(error.code) : ''
  const message = 'message' in error ? String(error.message) : ''
  if (BUSINESS_CODES.has(code) && message) return message
  if (/fetch|network/i.test(message)) return 'Sin conexión. Revisar internet y volver a intentar.'
  return fallback
}
