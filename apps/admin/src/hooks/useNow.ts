import { useEffect, useState } from 'react'

const TICK_MS = 30_000

/** La hora actual, para lo que tiene que avanzar en pantalla sin que cambie ningún dato. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), TICK_MS)
    return () => window.clearInterval(timer)
  }, [])
  return now
}
