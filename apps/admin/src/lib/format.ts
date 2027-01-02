const LOCALE = 'es-AR'
export const TIME_ZONE = 'America/Argentina/Jujuy'

const money = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })
const time = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const dayAndTime = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
// en-CA escribe la fecha como AAAA-MM-DD, que es el formato de orders.service_date.
const isoDate = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })

export function formatMoney(amount: number): string {
  return money.format(amount)
}

export function localDate(date: Date): string {
  return isoDate.format(date)
}

/**
 * orders.created_at es timestamp sin zona y guarda UTC, así que llega sin la marca. Sin
 * ella el navegador lo leería como hora local.
 */
export function utcTimestamp(value: string): string {
  return /(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`
}

/** Cuánto hace que entró el pedido. Nulo si no es de hoy: ahí sirve más la fecha. */
export function formatElapsed(createdAt: string, now: Date): string | null {
  const date = new Date(createdAt)
  if (localDate(date) !== localDate(now)) return null
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60_000))
  if (minutes < 60) return `hace ${minutes} min`
  const rest = minutes % 60
  return `hace ${Math.floor(minutes / 60)} h${rest > 0 ? ` ${rest} min` : ''}`
}

/** Hora del pedido, con el día adelante si no es de hoy. */
export function formatOrderTime(createdAt: string, now: Date): string {
  const date = new Date(createdAt)
  return localDate(date) === localDate(now) ? time.format(date) : dayAndTime.format(date)
}
