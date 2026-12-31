import { createClient } from '@supabase/supabase-js'
import type { Database } from '@tamal/shared'
import { fetchWithTimeout } from './fetchWithTimeout'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error('Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Ver apps/admin/.env.example')
}

export const supabase = createClient<Database>(url, anonKey, { global: { fetch: fetchWithTimeout } })
