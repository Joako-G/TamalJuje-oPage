import { createClient } from '@supabase/supabase-js'
import type { Database } from '@tamal/shared'
import { fetchWithTimeout } from './fetchWithTimeout'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error('Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Ver apps/admin/.env.example')
}

/**
 * Si no puede renovar la sesión, el cliente consulta la base como anónimo, y RLS contesta
 * con listas vacías en vez de un error. El panel nunca consulta sin una persona identificada.
 * Con AbortError no reintenta la lectura.
 */
const panelFetch: typeof fetch = async (input, init) => {
  const isAnonymous = new Headers(init?.headers).get('Authorization') === `Bearer ${anonKey}`
  if (isAnonymous && String(input).includes('/rest/v1/')) {
    throw new DOMException('No hay una sesión activa.', 'AbortError')
  }
  return fetchWithTimeout(input, init)
}

export const supabase = createClient<Database>(url, anonKey, { global: { fetch: panelFetch } })
