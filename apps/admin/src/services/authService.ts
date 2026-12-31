import { supabase } from '../lib/supabase'

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
}

export async function signOut(): Promise<void> {
  // Solo este dispositivo: la misma cuenta puede estar abierta en otro celular del local.
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  if (error) throw error
}
