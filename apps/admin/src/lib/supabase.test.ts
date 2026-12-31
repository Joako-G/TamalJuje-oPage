import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorMessage, isServerRejection } from './errors'
import { REQUEST_TIMEOUT_MS } from './fetchWithTimeout'
import { supabase } from './supabase'

/** Una red colgada: no contesta nunca, salvo que se cancele el pedido. */
const stalledFetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
  init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
}))

function withSession(session: { access_token: string } | null) {
  vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session }, error: null } as never)
}

describe('tiempo límite de los pedidos al servidor', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    stalledFetch.mockClear()
    vi.stubGlobal('fetch', stalledFetch)
    withSession({ access_token: 'token-del-personal' })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('una acción colgada termina con un error de conexión y sin saber si se guardó', async () => {
    let error: unknown
    void supabase.rpc('claim_order', { p_order_id: 'o1' }).then((result) => { error = result.error })
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1)
    expect(stalledFetch).toHaveBeenCalledOnce()
    expect(error).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(errorMessage(error, 'Falló')).toMatch(/Sin conexión/)
    expect(isServerRejection(error)).toBe(false)
  })

  // Si no se pudo renovar la sesión, el cliente consulta como anónimo y RLS devuelve una
  // lista vacía: la cocina vería "No hay pedidos pendientes".
  it('sin sesión no consulta como anónimo: avisa que no hay conexión', async () => {
    withSession(null)
    const { data, error } = await supabase.from('orders').select('id')
    expect(data).toBeNull()
    expect(errorMessage(error, 'Falló')).toMatch(/Sin conexión/)
    expect(stalledFetch).not.toHaveBeenCalled()
  })

  it('un ingreso colgado también avisa que no hay conexión', async () => {
    let error: unknown
    void supabase.auth.signInWithPassword({ email: 'a@b.test', password: 'x' }).then((result) => { error = result.error })
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    expect(errorMessage(error, 'Falló')).toMatch(/Sin conexión/)
  })

  it('una lectura colgada también termina, sin sumar reintentos automáticos', async () => {
    let error: unknown
    void supabase.from('sides').select('id').then((result) => { error = result.error })
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    expect(errorMessage(error, 'Falló')).toMatch(/Sin conexión/)
    expect(stalledFetch).toHaveBeenCalledOnce()
  })
})
