import type { StaffRole } from '@tamal/shared'
import { supabase } from '../lib/supabase'

export interface StaffMember {
  userId: string
  displayName: string
  role: StaffRole
}

/** Devuelve null si la persona no es personal activo. */
export async function fetchStaffMember(userId: string): Promise<StaffMember | null> {
  const { data, error } = await supabase
    .from('staff_members')
    .select('user_id, display_name, role, active')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data?.active) return null
  return { userId: data.user_id, displayName: data.display_name, role: data.role as StaffRole }
}

/** Nombre de cada persona del local por id, incluida la gente de baja. */
export async function fetchStaffNames(): Promise<Map<string, string>> {
  const { data, error } = await supabase.rpc('staff_directory')
  if (error) throw error
  return new Map(data.map((person) => [person.user_id, person.display_name]))
}
