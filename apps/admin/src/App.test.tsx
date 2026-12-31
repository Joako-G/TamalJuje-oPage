import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'
import { useDraftOrder } from './hooks/useDraftOrder'

type AuthCallback = (event: string, session: { user: { id: string } } | null) => void

const mocks = vi.hoisted(() => ({
  auth: { notify: null as null | ((userId: string | null, event?: string) => void) },
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  staffRow: vi.fn(),
}))

vi.mock('./lib/supabase', () => {
  const query = {
    select: () => query, eq: () => query, or: () => query, order: () => query, is: () => query,
    maybeSingle: () => mocks.staffRow(),
    then: (resolve: (value: unknown) => void) => resolve({ data: [], error: null }),
  }
  const channel = { on: () => channel, subscribe: () => channel }
  return {
    supabase: {
      auth: {
        onAuthStateChange: (callback: AuthCallback) => {
          mocks.auth.notify = (userId, event = userId ? 'SIGNED_IN' : 'SIGNED_OUT') =>
            callback(event, userId ? { user: { id: userId } } : null)
          queueMicrotask(() => mocks.auth.notify?.(null, 'INITIAL_SESSION'))
          return { data: { subscription: { unsubscribe: () => undefined } } }
        },
        signInWithPassword: mocks.signInWithPassword,
        signOut: mocks.signOut,
      },
      from: () => query,
      rpc: async () => ({ data: [], error: null }),
      channel: () => channel,
      removeChannel: async () => 'ok',
    },
  }
})

function renderApp() {
  render(<MemoryRouter><SessionProvider><App /></SessionProvider></MemoryRouter>)
}

async function logIn() {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), 'ana@local.test')
  await user.type(screen.getByLabelText('Contraseña'), 'clave')
  await user.click(screen.getByRole('button', { name: 'Ingresar' }))
  return user
}

const row = (changes = {}) => ({
  data: { user_id: 'u1', display_name: 'Ana', role: 'PEDIDOS', active: true, ...changes }, error: null,
})

describe('acceso al panel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useDraftOrder.getState().reset()
    mocks.signInWithPassword.mockImplementation(async () => { mocks.auth.notify?.('u1'); return { error: null } })
    mocks.signOut.mockImplementation(async () => { mocks.auth.notify?.(null); return { error: null } })
  })

  it('muestra los pedidos al personal activo y permite salir', async () => {
    mocks.staffRow.mockResolvedValue(row())
    renderApp()
    const user = await logIn()
    expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeVisible()
    expect(screen.getByText('Ana')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('button', { name: 'Ingresar' })).toBeVisible()
  })

  it.each([['PEDIDOS', false], ['CATALOGO', true], ['ADMIN', true]])('con rol %s, ver el menú es %s', async (role, visible) => {
    mocks.staffRow.mockResolvedValue(row({ role }))
    renderApp()
    await logIn()
    await screen.findByRole('heading', { name: 'Pedidos' })
    expect(screen.queryByRole('link', { name: 'Menú' }) !== null).toBe(visible)
  })

  it('al salir borra el pedido a medio cargar', async () => {
    mocks.staffRow.mockResolvedValue(row())
    renderApp()
    const user = await logIn()
    useDraftOrder.getState().update({ customer: { name: 'Luis', lastname: 'Vera', phone: '', notes: '' } })
    await user.click(await screen.findByRole('button', { name: 'Salir' }))
    await screen.findByRole('button', { name: 'Ingresar' })
    expect(useDraftOrder.getState().customer.name).toBe('')
  })

  it('si no pudo recuperar la sesión al abrir, conserva el pedido sin confirmar', async () => {
    useDraftOrder.getState().update({ delivery: 'unconfirmed' })
    renderApp()
    await screen.findByRole('button', { name: 'Ingresar' })
    expect(useDraftOrder.getState().delivery).toBe('unconfirmed')
  })

  it('al volver a entrar con la misma cuenta no muestra el acceso anterior', async () => {
    mocks.staffRow.mockResolvedValue(row({ active: false }))
    renderApp()
    const user = await logIn()
    await user.click(await screen.findByRole('button', { name: 'Salir' }))
    let answer: (value: unknown) => void = () => undefined
    mocks.staffRow.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    await logIn()
    expect(screen.queryByRole('heading', { name: 'Sin acceso al panel' })).not.toBeInTheDocument()
    answer(row())
    expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeVisible()
  })

  it('salir y entrar en el mismo instante no lo deja cargando', async () => {
    mocks.staffRow.mockResolvedValue(row())
    renderApp()
    await logIn()
    await screen.findByRole('heading', { name: 'Pedidos' })
    act(() => { mocks.auth.notify?.(null); mocks.auth.notify?.('u1') })
    expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeVisible()
  })

  it('avisa cuando las credenciales no son válidas', async () => {
    mocks.signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials', message: 'Invalid login credentials' } })
    renderApp()
    await logIn()
    expect(await screen.findByRole('alert')).toHaveTextContent('Email o contraseña incorrectos.')
  })

  it.each([
    ['no está en el personal', { data: null, error: null }],
    ['está de baja', row({ active: false })],
  ])('rechaza una cuenta que %s', async (_caso, response) => {
    mocks.staffRow.mockResolvedValue(response)
    renderApp()
    await logIn()
    expect(await screen.findByRole('heading', { name: 'Sin acceso al panel' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Pedidos' })).not.toBeInTheDocument()
  })

  it('permite reintentar si falla la validación del acceso', async () => {
    mocks.staffRow.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } })
    renderApp()
    const user = await logIn()
    const retry = await screen.findByRole('button', { name: 'Reintentar' })
    mocks.staffRow.mockResolvedValue(row())
    await user.click(retry)
    expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeVisible()
  })
})
