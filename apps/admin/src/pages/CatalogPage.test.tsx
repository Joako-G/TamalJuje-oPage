import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Catalog } from '../domain/catalog'
import * as catalogService from '../services/catalogService'
import { CatalogPage } from './CatalogPage'

vi.mock('../services/catalogService')

const service = vi.mocked(catalogService)

const catalog = (enabled: boolean, menuDay: boolean, isAvailable: boolean): Catalog => ({
  dishes: [{ id: 'tamal', name: 'Tamal', description: '', price: 3000, imageUrl: null, enabled, menuDay, maxSides: 0, allowsExtra: false, defaultSideIds: [] }],
  sides: [{ id: 'papa', name: 'Papa', isAvailable, isExtra: false }],
})

describe('CatalogPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    service.fetchCatalog.mockResolvedValueOnce(catalog(true, true, true))
  })

  it.each([
    ['Tamal: Activo', 'setDishEnabled', 'tamal', catalog(false, true, true)],
    ['Tamal: En el menú de hoy', 'setDishMenuDay', 'tamal', catalog(true, false, true)],
    ['Papa: Disponible', 'setSideAvailable', 'papa', catalog(true, true, false)],
  ] as const)('apaga "%s"', async (name, method, id, after) => {
    const user = userEvent.setup()
    render(<CatalogPage />, { wrapper: MemoryRouter })
    const toggle = await screen.findByRole('switch', { name })
    expect(toggle).toBeChecked()
    service.fetchCatalog.mockResolvedValue(after)
    await user.click(toggle)
    expect(service[method]).toHaveBeenCalledWith(id, false)
    expect(screen.getByRole('switch', { name })).not.toBeChecked()
    expect(screen.getAllByRole('switch').filter((item) => item.getAttribute('aria-checked') === 'false')).toHaveLength(1)
  })

  it('una lectura vieja que llega tarde no pisa el cambio', async () => {
    const user = userEvent.setup()
    render(<CatalogPage />, { wrapper: MemoryRouter })
    const name = 'Tamal: Activo'
    const toggle = await screen.findByRole('switch', { name })
    let resolveOld: (value: Catalog) => void = () => undefined
    service.fetchCatalog.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve }))
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    service.fetchCatalog.mockResolvedValue(catalog(false, true, true))
    await user.click(toggle)
    expect(screen.getByRole('switch', { name })).not.toBeChecked()
    await act(async () => resolveOld(catalog(true, true, true)))
    expect(screen.getByRole('switch', { name })).not.toBeChecked()
  })

  it('si la base lo rechaza, avisa y el interruptor queda como estaba', async () => {
    const user = userEvent.setup()
    service.fetchCatalog.mockResolvedValue(catalog(true, true, true))
    service.setSideAvailable.mockRejectedValue({ code: '42501', message: 'No tiene permiso para cambiar el menú.' })
    render(<CatalogPage />, { wrapper: MemoryRouter })
    await user.click(await screen.findByRole('switch', { name: 'Papa: Disponible' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permiso para cambiar el menú.')
    expect(screen.getByRole('switch', { name: 'Papa: Disponible' })).toBeChecked()
  })
})
