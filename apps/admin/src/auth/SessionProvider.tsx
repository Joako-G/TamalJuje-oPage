import { useEffect, useState, type ReactNode } from 'react'
import { useDraftOrder } from '../hooks/useDraftOrder'
import { supabase } from '../lib/supabase'
import { fetchStaffMember, type StaffMember } from '../services/staffService'
import { SessionContext, type SessionState } from './sessionContext'

type StaffResult = { userId: string; staff: StaffMember | null; failed: boolean }

export function SessionProvider({ children }: { children: ReactNode }) {
  // undefined: todavía no se sabe si hay sesión.
  const [userId, setUserId] = useState<string | null | undefined>(undefined)
  const [result, setResult] = useState<StaffResult | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setUserId(session?.user.id ?? null)
      // El acceso pudo cambiar antes del próximo ingreso, aunque sea con la misma cuenta.
      // El contador fuerza la consulta aunque salir y entrar lleguen juntos.
      if (!session) {
        setResult(null)
        setAttempt((value) => value + 1)
      }
      // Quien ingrese después en este celular no tiene que ver los datos de otro cliente.
      // Solo al salir: sin señal, al abrir puede no haber sesión y el pedido sigue pendiente.
      if (event === 'SIGNED_OUT') useDraftOrder.getState().clear()
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!userId) return
    let current = true
    fetchStaffMember(userId)
      .then((staff) => { if (current) setResult({ userId, staff, failed: false }) })
      .catch(() => { if (current) setResult({ userId, staff: null, failed: true }) })
    return () => { current = false }
  }, [userId, attempt])

  function retry() {
    setResult(null)
    setAttempt((value) => value + 1)
  }

  let state: SessionState
  if (userId === undefined) state = { status: 'loading' }
  else if (userId === null) state = { status: 'signedOut' }
  else if (result?.userId !== userId) state = { status: 'loading' }
  else if (result.failed) state = { status: 'error', retry }
  else if (!result.staff) state = { status: 'denied' }
  else state = { status: 'ready', staff: result.staff }

  return <SessionContext value={state}>{children}</SessionContext>
}
