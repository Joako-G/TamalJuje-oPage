/** Con mala señal, un pedido puede quedar colgado minutos sin que el navegador lo dé por caído. */
export const REQUEST_TIMEOUT_MS = 15_000

/**
 * Se cancela con el AbortError por defecto, y no con AbortSignal.timeout, porque el cliente
 * de Supabase reintenta solo las lecturas que fallan por cualquier otro error, y la espera
 * se multiplicaría.
 */
export const fetchWithTimeout: typeof fetch = (input, init) => {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (init?.signal?.aborted) abort()
  init?.signal?.addEventListener('abort', abort, { once: true })
  // Sigue corriendo después de los encabezados: el cuerpo de la respuesta también se puede colgar.
  setTimeout(abort, REQUEST_TIMEOUT_MS)
  return fetch(input, { ...init, signal: controller.signal })
}
