import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Catalog, Dish } from '../domain/catalog'
import { useDraftOrder } from '../hooks/useDraftOrder'
import * as catalogService from '../services/catalogService'
import * as ordersService from '../services/ordersService'
import { NewOrderPage } from './NewOrderPage'

vi.mock('../services/catalogService')
vi.mock('../services/ordersService')

const createOrder = vi.mocked(ordersService.createOrder)

const dish = (changes: Partial<Dish>): Dish => ({
  id: 'tamal', name: 'Tamal', description: '', price: 3000, imageUrl: null, enabled: true, menuDay: true, maxSides: 0, allowsExtra: false,
  defaultSideIds: [], ...changes,
})

const catalog: Catalog = {
  dishes: [
    dish({}),
    dish({ id: 'picante', name: 'Picante', price: 5000, maxSides: 2, allowsExtra: true, defaultSideIds: ['arroz'] }),
    dish({ id: 'locro', name: 'Locro', menuDay: false }),
  ],
  sides: [
    { id: 'arroz', name: 'Arroz', isAvailable: true, isExtra: false },
    { id: 'papa', name: 'Papa', isAvailable: true, isExtra: false },
    { id: 'pure', name: 'Puré', isAvailable: true, isExtra: false },
    { id: 'fritas', name: 'Fritas', isAvailable: false, isExtra: false },
    { id: 'chuño', name: 'Chuño', isAvailable: true, isExtra: true },
  ],
}

async function openPage() {
  const user = userEvent.setup()
  render(<NewOrderPage />)
  await screen.findByRole('button', { name: 'Agregar Tamal' })
  return user
}

async function fillCustomer(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Nombre'), 'Ana')
  await user.type(screen.getByLabelText('Apellido'), 'Paz')
}

describe('NewOrderPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('scrollTo', vi.fn())
    useDraftOrder.getState().reset()
    vi.mocked(catalogService.fetchCatalog).mockResolvedValue(catalog)
    createOrder.mockResolvedValue({ number: 41, total: 5000 })
  })

  it('ofrece solo los platos del menú de hoy', async () => {
    await openPage()
    expect(screen.getByRole('button', { name: 'Agregar Picante' })).toBeVisible()
    expect(screen.queryByText('Locro')).not.toBeInTheDocument()
  })

  it('crea un pedido con guarniciones, extra, canal y pago', async () => {
    const user = await openPage()
    await user.click(screen.getByRole('button', { name: 'Agregar Picante' }))
    expect(screen.getByRole('checkbox', { name: 'Arroz' })).toBeChecked()
    expect(screen.queryByRole('checkbox', { name: 'Fritas' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Papa' }))
    expect(screen.getByRole('checkbox', { name: 'Puré' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: 'Chuño' }))
    await user.click(screen.getByRole('button', { name: 'Agregar al pedido' }))
    await fillCustomer(user)
    await user.click(screen.getByRole('radio', { name: 'WhatsApp' }))
    await user.click(screen.getByRole('radio', { name: 'Efectivo' }))
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))

    expect(await screen.findByText(/Pedido #41 creado/)).toBeVisible()
    const sent = createOrder.mock.calls[0][0]
    expect(sent).toMatchObject({ channel: 'WHATSAPP', paymentMethod: 'EFECTIVO', customer: { name: 'Ana', lastname: 'Paz' } })
    expect(sent.lines[0].sides.map(({ id }) => id)).toEqual(['arroz', 'papa'])
    expect(sent.lines[0].extra?.id).toBe('chuño')
    expect(screen.getByText('Todavía no hay platos.')).toBeVisible()
  })

  it('abre un solo plato a la vez', async () => {
    vi.mocked(catalogService.fetchCatalog).mockResolvedValue({
      ...catalog, dishes: [...catalog.dishes, dish({ id: 'milanesa', name: 'Milanesa', maxSides: 1 })],
    })
    const user = await openPage()
    await user.click(screen.getByRole('button', { name: 'Agregar Picante' }))
    await user.click(screen.getByRole('button', { name: 'Agregar Milanesa' }))
    expect(screen.getByRole('button', { name: 'Agregar Picante' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Cerrar Milanesa' })).toBeVisible()
    expect(screen.getAllByRole('button', { name: 'Agregar al pedido' })).toHaveLength(1)

    // Uno sin guarniciones se agrega directo, y también cierra el que estaba abierto.
    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    expect(screen.queryByRole('button', { name: 'Agregar al pedido' })).not.toBeInTheDocument()
  })

  it('no deja escribir letras en el teléfono ni números en el nombre', async () => {
    const user = await openPage()
    await user.type(screen.getByLabelText('Teléfono (opcional)'), 'dsa388 555das1234')
    expect(screen.getByLabelText('Teléfono (opcional)')).toHaveValue('388 5551234')
    await user.type(screen.getByLabelText('Nombre'), 'Ana 2')
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana ')
  })

  it('marca el campo mal completado y lleva el foco ahí', async () => {
    const user = await openPage()
    const phone = screen.getByLabelText('Teléfono (opcional)')
    await user.type(phone, '388')
    expect(phone).not.toBeInvalid()
    await user.tab()
    // No enseguida: el aviso corre el botón que se puede estar tocando.
    expect(phone).not.toBeInvalid()
    await waitFor(() => expect(phone).toBeInvalid())
    expect(phone).toHaveAccessibleDescription(/10 dígitos/)

    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    await user.type(screen.getByLabelText('Nombre'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    expect(screen.getByLabelText('Apellido')).toBeInvalid()
    expect(screen.getByLabelText('Apellido')).toHaveFocus()
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('no envía un pedido incompleto', async () => {
    const user = await openPage()
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Agregar al menos un plato.')
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('no deja cambiar el pedido mientras se está enviando', async () => {
    const user = await openPage()
    let finish: (order: ordersService.CreatedOrder) => void = () => undefined
    createOrder.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    await fillCustomer(user)
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    expect(screen.getByRole('button', { name: 'Agregar Tamal' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Sumar un Tamal' })).toBeDisabled()
    expect(screen.getByLabelText('Nombre')).toBeDisabled()
    finish({ number: 41, total: 3000 })
    expect(await screen.findByText(/Pedido #41 creado/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Agregar Tamal' })).toBeEnabled()
  })

  it('si no se sabe si se guardó, exige reintentar igual antes de cambiarlo', async () => {
    const user = await openPage()
    createOrder.mockRejectedValueOnce({ code: '', message: 'TypeError: Failed to fetch' })
    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    await fillCustomer(user)
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    expect(await screen.findByText(/No se sabe si el pedido llegó a guardarse/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Agregar Tamal' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Efectivo' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await screen.findByText(/Pedido #41 creado/)
    expect(createOrder.mock.calls[1][0]).toEqual(createOrder.mock.calls[0][0])
    expect(screen.getByRole('button', { name: 'Agregar Tamal' })).toBeEnabled()
  })

  it('un rechazo de permisos al reintentar no aclara si el primer envío se guardó', async () => {
    const user = await openPage()
    createOrder.mockRejectedValueOnce({ code: '', message: 'TypeError: Failed to fetch' })
    createOrder.mockRejectedValueOnce({ code: '42501', message: 'Acceso denegado' })
    createOrder.mockRejectedValueOnce({ code: '22023', message: 'Plato no disponible' })
    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    await fillCustomer(user)
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Acceso denegado')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Agregar Tamal' })).toBeDisabled()

    // La base busca la clave antes de validar: este rechazo sí confirma que no se guardó.
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Plato no disponible')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Agregar Tamal' })).toBeEnabled()
  })

  it('una respuesta tardía no toca el pedido siguiente', async () => {
    const user = await openPage()
    let fail: (error: unknown) => void = () => undefined
    createOrder.mockReturnValue(new Promise((_resolve, reject) => { fail = reject }))
    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    await fillCustomer(user)
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    act(() => useDraftOrder.getState().reset())
    await act(async () => fail({ code: '', message: 'Failed to fetch' }))
    expect(useDraftOrder.getState().delivery).toBe('editing')
  })

  it('si la base lo rechazó, se puede corregir', async () => {
    const user = await openPage()
    createOrder.mockRejectedValueOnce({ code: '22023', message: 'Guarnición no disponible' })
    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    await fillCustomer(user)
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: 'Agregar Tamal' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Crear pedido' })).toBeEnabled()
  })

  it('reintenta con la misma clave y la cambia recién en el pedido siguiente', async () => {
    const user = await openPage()
    createOrder.mockRejectedValueOnce({ code: '', message: 'TypeError: Failed to fetch' })
    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    await fillCustomer(user)
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sin conexión/)
    const form = screen.getByRole('form', { name: 'Datos del pedido' })
    expect(within(form).getByText('Tamal')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await screen.findByText(/Pedido #41 creado/)
    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    await fillCustomer(user)
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    await screen.findByText(/Pedido #41 creado/)

    const keys = createOrder.mock.calls.map(([order]) => order.idempotencyKey)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
  })

  it('muestra el rechazo de la base y vuelve a leer el menú', async () => {
    const user = await openPage()
    createOrder.mockRejectedValue({ code: '22023', message: 'Plato no disponible' })
    await user.click(screen.getByRole('button', { name: 'Agregar Tamal' }))
    await fillCustomer(user)
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Plato no disponible')
    expect(catalogService.fetchCatalog).toHaveBeenCalledTimes(2)
  })
})
