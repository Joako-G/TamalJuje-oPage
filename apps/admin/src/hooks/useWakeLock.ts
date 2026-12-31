import { useEffect } from 'react'

/** Mantiene la pantalla encendida mientras el panel está a la vista. */
export function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let active = true

    async function request() {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (active) lock = next
        else await next.release()
      } catch {
        // El navegador puede negarlo, por ejemplo con poca batería. El panel funciona igual.
      }
    }

    // El navegador suelta el bloqueo al ocultar la página, así que se pide de nuevo al volver.
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [])
}
