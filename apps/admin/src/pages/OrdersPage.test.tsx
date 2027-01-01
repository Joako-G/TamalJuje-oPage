import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionContext } from '../auth/sessionContext'
import type { Order } from '../domain/order'
import * as ordersService from '../services/ordersService'
import * as staffService from '../services/staffService'
import { OrdersPage } from './OrdersPage'

vi.mock('../services/ordersService')
vi.mock('../services/staffService')

const service = vi.mocked(ordersService)
let notifyChange: () => void
let notifyLive: (live: boolean) => void

function order(changes: Partial<Order> = {}): Order {
  return {
    id: 'o1', number: 41, status: 'CONFIRMADO', channel: 'WHATSAPP', customer: 'Luis Vera', phone: null, notes: 'Sin sal',
    total: 11000, paymentStatus: 'PENDIENTE', paymentMethod: null, createdAt: new Date().toISOString(),
    createdBy: 'berta', preparedBy: null, paymentUpdatedBy: null, revision: 0,
    items: [{ id: 'i1', dishName: 'Picante', quantity: 2, sides: ['Arroz', 'Papa'], extras: ['Chuño'] }], ...changes,
  }
}

function renderPage() {
  render(
    <SessionContext value={{ status: 'ready', staff: { userId: 'ana', displayName: 'Ana', role: 'PEDIDOS' } }}>
      <OrdersPage />
    </SessionContext>,
    { wrapper: MemoryRouter },
  )
  return userEvent.setup()
}

const findCard = () => screen.findByRole('article', { name: /#41 · Luis Vera/ })

describe('OrdersPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    service.fetchOrders.mockResolvedValue([order()])
    service.subscribeToOrders.mockImplementation((onChange, onLive) => {
      notifyChange = onChange
      notifyLive = onLive
      return () => undefined
    })
    vi.mocked(staffService.fetchStaffNames).mockResolvedValue(new Map([['ana', 'Ana'], ['berta', 'Berta']]))
  })

  it('muestra canal, quién lo tomó, pago, guarniciones, extra y notas', async () => {
    renderPage()
    const card = await findCard()
    expect(await within(card).findByText(/WhatsApp.*Lo tomó Berta/)).toBeVisible()
    expect(within(card).getByText('Sin pagar')).toBeVisible()
    expect(within(card).getByText('2 × Picante')).toBeVisible()
    expect(within(card).getByText('Arroz + Papa')).toBeVisible()
    expect(within(card).getByText('+ Chuño')).toBeVisible()
    expect(within(card).getByText('Sin sal')).toBeVisible()
  })

  it('toma un pedido y vuelve a leer la lista', async () => {
    const user = renderPage()
    const card = await findCard()
    service.fetchOrders.mockResolvedValue([order({ status: 'EN_PREPARACION', preparedBy: 'ana' })])
    await user.click(within(card).getByRole('button', { name: 'Yo lo preparo' }))
    expect(service.runOrderAction).toHaveBeenCalledWith('o1', 'claim')
    expect(await screen.findByText('Ana (yo)')).toBeVisible()
  })

  it('si otra persona lo tomó antes, muestra el motivo y actualiza la tarjeta', async () => {
    const user = renderPage()
    const card = await findCard()
    service.runOrderAction.mockRejectedValue({ code: '55006', message: 'El pedido ya lo tomó otra persona' })
    service.fetchOrders.mockResolvedValue([order({ status: 'EN_PREPARACION', preparedBy: 'berta' })])
    await user.click(within(card).getByRole('button', { name: 'Yo lo preparo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El pedido ya lo tomó otra persona')
    expect(await screen.findByText('Berta')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Yo lo preparo' })).not.toBeInTheDocument()
  })

  it('una acción que tarda no bloquea los demás pedidos ni borra su error', async () => {
    service.fetchOrders.mockResolvedValue([order(), order({ id: 'o2', number: 42 }), order({ id: 'o3', number: 43 })])
    service.runOrderAction.mockImplementation(async (id) => {
      if (id === 'o1') return new Promise(() => undefined)
      if (id === 'o2') throw { code: '55006', message: 'El pedido ya lo tomó otra persona' }
    })
    const user = renderPage()
    const claim = async (number: number) => within(await screen.findByRole('article', { name: new RegExp(`#${number} `) }))
      .getByRole('button', { name: 'Yo lo preparo' })
    await user.click(await claim(41))
    expect(await claim(41)).toBeDisabled()
    expect(await claim(42)).toBeEnabled()
    await user.click(await claim(42))
    await screen.findByText('El pedido ya lo tomó otra persona')
    await user.click(await claim(43))
    expect(service.runOrderAction).toHaveBeenCalledWith('o3', 'claim')
    expect(screen.getByText('El pedido ya lo tomó otra persona')).toBeVisible()
    expect(await claim(41)).toBeDisabled()
  })

  it('cobra en efectivo eligiendo el método', async () => {
    const user = renderPage()
    await findCard()
    await user.click(screen.getByRole('button', { name: 'Cobrar' }))
    await user.click(screen.getByRole('button', { name: 'Efectivo' }))
    expect(service.chargeOrder).toHaveBeenCalledWith('o1', 'EFECTIVO', 11000)
  })

  it('una transferencia exige confirmar que el dinero ingresó', async () => {
    const user = renderPage()
    await findCard()
    await user.click(screen.getByRole('button', { name: 'Cobrar' }))
    await user.click(screen.getByRole('button', { name: 'Transferencia' }))
    expect(service.chargeOrder).not.toHaveBeenCalled()
    expect(screen.getByText(/Verificar el ingreso en la app del banco/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'El dinero ya ingresó' }))
    expect(service.chargeOrder).toHaveBeenCalledWith('o1', 'TRANSFERENCIA', 11000)
  })

  it('explica por qué un pedido listo todavía no se puede entregar', async () => {
    service.fetchOrders.mockResolvedValue([order({ status: 'LISTO', preparedBy: 'berta' })])
    renderPage()
    const card = await findCard()
    expect(within(card).getByText('Falta confirmar el pago para entregar.')).toBeVisible()
    expect(within(card).queryByRole('button', { name: 'Entregado' })).not.toBeInTheDocument()
  })

  it('cancelar pide confirmación', async () => {
    const user = renderPage()
    await findCard()
    await user.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    expect(service.runOrderAction).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    expect(service.runOrderAction).toHaveBeenCalledWith('o1', 'cancel')
  })

  it('registra la devolución de un pedido pagado y cancelado, con confirmación', async () => {
    service.fetchOrders.mockResolvedValue([order({ status: 'CANCELADO', paymentStatus: 'PAGADO', paymentMethod: 'EFECTIVO' })])
    const user = renderPage()
    await user.click(await screen.findByText('Terminados (1)'))
    await user.click(screen.getByRole('button', { name: 'Registrar devolución' }))
    expect(screen.getByText('¿Ya se devolvió el dinero?')).toBeVisible()
    expect(service.refundOrder).not.toHaveBeenCalled()
    service.fetchOrders.mockResolvedValue([order({ status: 'CANCELADO', paymentStatus: 'ANULADO', paymentMethod: 'EFECTIVO' })])
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    expect(service.refundOrder).toHaveBeenCalledWith('o1')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Registrar devolución' })).not.toBeInTheDocument())
  })

  it('un pedido nuevo aparece solo', async () => {
    renderPage()
    await findCard()
    service.fetchOrders.mockResolvedValue([order(), order({ id: 'o2', number: 42, customer: 'Eva Ríos' })])
    act(() => notifyChange())
    expect(await screen.findByRole('article', { name: /#42 · Eva Ríos/ })).toBeVisible()
  })

  it('avisa el corte de tiempo real y al volver se pone al día', async () => {
    renderPage()
    await findCard()
    act(() => notifyLive(false))
    expect(screen.getByText(/Sin conexión en tiempo real/)).toBeVisible()
    const calls = service.fetchOrders.mock.calls.length
    act(() => notifyLive(true))
    expect(screen.queryByText(/Sin conexión en tiempo real/)).not.toBeInTheDocument()
    await waitFor(() => expect(service.fetchOrders.mock.calls.length).toBeGreaterThan(calls))
  })

  it('una respuesta vieja no pisa a una más nueva', async () => {
    renderPage()
    await findCard()
    let resolveOld: (orders: Order[]) => void = () => undefined
    service.fetchOrders.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve }))
    const calls = service.fetchOrders.mock.calls.length
    act(() => notifyChange())
    await waitFor(() => expect(service.fetchOrders.mock.calls.length).toBe(calls + 1))
    service.fetchOrders.mockResolvedValue([order({ status: 'LISTO' })])
    act(() => notifyChange())
    expect(await screen.findByRole('heading', { name: /^Listo/ })).toBeVisible()
    await act(async () => resolveOld([order()]))
    expect(screen.getByRole('heading', { name: /^Listo/ })).toBeVisible()
  })

  it('ofrece editar mientras no esté cobrado, y marca los editados', async () => {
    service.fetchOrders.mockResolvedValue([order({ revision: 1 }), order({ id: 'o2', number: 42, paymentStatus: 'PAGADO' })])
    renderPage()
    const card = await findCard()
    expect(within(card).getByRole('link', { name: 'Editar' })).toHaveAttribute('href', '/pedidos/o1/editar')
    expect(within(card).getByText('Editado')).toBeVisible()
    const paid = screen.getByRole('article', { name: /#42/ })
    expect(within(paid).queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument()
    expect(within(paid).queryByText('Editado')).not.toBeInTheDocument()
  })
})
