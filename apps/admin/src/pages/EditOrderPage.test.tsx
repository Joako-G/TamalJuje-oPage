import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toOrderItems } from '../domain/draftOrder'
import * as catalogService from '../services/catalogService'
import * as ordersService from '../services/ordersService'
import { EditOrderPage } from './EditOrderPage'

vi.mock('../services/catalogService')
vi.mock('../services/ordersService')

const service = vi.mocked(ordersService)

const order = (changes: Partial<ordersService.OrderToEdit> = {}): ordersService.OrderToEdit => ({
  id: 'o1', number: 41, revision: 3, editable: true,
  customer: { name: 'Luis', lastname: 'Vera', phone: '+5493885551234', notes: 'Sin sal' },
  lines: [
    // El tamal se pidió a 2000 y hoy vale 3000.
    { key: 'item:i1', itemId: 'i1', dishId: 'tamal', dishName: 'Tamal', unitPrice: 2000, quantity: 2, sides: [], extra: null },
    { key: 'item:i2', itemId: 'i2', dishId: 'locro', dishName: 'Locro', unitPrice: 6000, quantity: 1, sides: [], extra: null },
  ],
  ...changes,
})

async function openPage() {
  render(
    <MemoryRouter initialEntries={['/pedidos/o1/editar']}>
      <Routes>
        <Route path="/" element={<p>Lista de pedidos</p>} />
        <Route path="/pedidos/:id/editar" element={<EditOrderPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const findSave = () => screen.findByRole('button', { name: 'Guardar cambios' })

describe('EditOrderPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    service.fetchOrderToEdit.mockResolvedValue(order())
    vi.mocked(catalogService.fetchCatalog).mockResolvedValue({
      dishes: [{
        id: 'tamal', name: 'Tamal', description: '', price: 3000, imageUrl: null, enabled: true, menuDay: true,
        maxSides: 0, allowsExtra: false, defaultSideIds: [],
      }],
      sides: [],
    })
  })

  it('suma, quita y agrega platos, y vuelve a la lista', async () => {
    const user = await openPage()
    const save = await findSave()
    expect(screen.getByRole('heading', { name: 'Editar pedido #41' })).toBeVisible()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Luis')
    expect(screen.getByText('$ 10.000')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Sumar un Tamal' }))
    await user.click(screen.getByRole('button', { name: 'Quitar un Locro' }))
    // Uno nuevo va aparte, porque toma el precio de hoy.
    await user.click(await screen.findByRole('button', { name: 'Agregar Tamal' }))
    expect(screen.getByText('$ 9.000')).toBeVisible()
    await user.click(save)
    expect(await screen.findByText('Lista de pedidos')).toBeVisible()
    const sent = service.updateOrder.mock.calls[0][0]
    expect(sent).toMatchObject({ id: 'o1', revision: 3, customer: { lastname: 'Vera', notes: 'Sin sal' } })
    expect(toOrderItems(sent.lines)).toEqual([
      { id: 'i1', quantity: 3 }, { dish_id: 'tamal', quantity: 1, side_ids: [], extra_side_id: null },
    ])
  })

  it('no envía un pedido vacío', async () => {
    service.fetchOrderToEdit.mockResolvedValue(order({ lines: [{ ...order().lines[1] }] }))
    const user = await openPage()
    const save = await findSave()
    await user.click(screen.getByRole('button', { name: 'Quitar un Locro' }))
    await user.click(save)
    expect(screen.getByRole('alert')).toHaveTextContent('Agregar al menos un plato.')
    expect(service.updateOrder).not.toHaveBeenCalled()
  })

  it('si otra persona lo cambió, avisa, conserva lo escrito y deja volver a abrirlo', async () => {
    const message = 'El pedido cambió mientras se editaba. Volver a abrirlo.'
    service.updateOrder.mockRejectedValue({ code: '55006', message })
    const user = await openPage()
    const save = await findSave()
    await user.type(screen.getByLabelText('Notas (opcional)'), ' ni picante')
    await user.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('Notas (opcional)')).toHaveValue('Sin sal ni picante')

    service.fetchOrderToEdit.mockResolvedValue(order({ revision: 4, customer: { ...order().customer, notes: 'Para llevar' } }))
    await user.click(screen.getByRole('button', { name: 'Volver a abrir el pedido' }))
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    await findSave()
    expect(screen.getByLabelText('Notas (opcional)')).toHaveValue('Para llevar')
  })

  it('no muestra el formulario si ya no se puede editar o no existe', async () => {
    service.fetchOrderToEdit.mockResolvedValue(order({ editable: false }))
    await openPage()
    expect(await screen.findByText(/todavía no está listo ni cobrado/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument()
  })

  it('reintenta si no pudo cargar el pedido', async () => {
    service.fetchOrderToEdit.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const user = await openPage()
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await findSave()).toBeVisible()
  })
})
