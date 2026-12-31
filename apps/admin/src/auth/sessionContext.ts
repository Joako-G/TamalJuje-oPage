import { createContext, useContext } from 'react'
import type { StaffMember } from '../services/staffService'

export type SessionState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'denied' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; staff: StaffMember }

export const SessionContext = createContext<SessionState | null>(null)

export function useSession(): SessionState {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession necesita un SessionProvider')
  return session
}

/** Para pantallas que solo se muestran con la sesión lista. */
export function useStaff(): StaffMember {
  const session = useSession()
  if (session.status !== 'ready') throw new Error('useStaff necesita una sesión lista')
  return session.staff
}
