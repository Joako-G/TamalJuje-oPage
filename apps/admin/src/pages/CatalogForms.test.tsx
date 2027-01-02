import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Catalog } from '../domain/catalog'
import * as photo from '../lib/photo'
import * as catalogService from '../services/catalogService'
import { DishFormPage } from './DishFormPage'
import { SideFormPage } from './SideFormPage'

vi.mock('../services/catalogService')
vi.mock('../lib/photo')

const service = vi.mocked(catalogService)

const catalog: Catalog = {
  dishes: [{
    id: 'picante', name: 'Picante', description: 'De pollo', price: 5000, imageUrl: 'http://fotos.test/p.jpg', enabled: true,
    menuDay: true, maxSides: 2, allowsExtra: true, defaultSideIds: ['arroz', 'papa'],
  }],
  sides: [
    { id: 'arroz', name: 'Arroz', isAvailable: true, isExtra: false },
    { id: 'chuño', name: 'Chuño', isAvailable: true, isExtra: true },
    { id: 'ensalada', name: 'Ensalada', isAvailable: false, isExtra: false },
    { id: 'papa', name: 'Papa', isAvailable: true, isExtra: false },
  ],
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/menu" element={<p>Listado</p>} />
        <Route path="/menu/platos/nuevo" element={<DishFormPage />} />
        <Route path="/menu/platos/:id" element={<DishFormPage />} />
        <Route path="/menu/guarniciones/nueva" element={<SideFormPage />} />
        <Route path="/menu/guarniciones/:id" element={<SideFormPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const save = () => screen.getByRole('button', { name: 'Guardar' })

beforeEach(() => {
  vi.resetAllMocks()
  service.fetchCatalog.mockResolvedValue(catalog)
  URL.createObjectURL = vi.fn(() => 'blob:foto')
  URL.revokeObjectURL = vi.fn()
})

describe('formulario de platos', () => {
  it('crea un plato con foto y guarniciones, y vuelve al listado', async () => {
    const resized = new Blob(['chica'])
    vi.mocked(photo.resizePhoto).mockResolvedValue(resized)
    const user = renderAt('/menu/platos/nuevo')
    await user.type(await screen.findByLabelText('Nombre'), ' Locro ')
    await user.type(screen.getByLabelText('Descripción'), 'Con chorizo')
    await user.type(screen.getByLabelText('Precio'), '6.500')
    await user.upload(screen.getByLabelText('Foto'), new File(['x'], 'foto.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByRole('img', { name: 'Foto del plato' })).toHaveAttribute('src', 'blob:foto')
    await user.click(screen.getByRole('radio', { name: 'Una' }))
    await user.click(screen.getByRole('checkbox', { name: 'Papa' }))
    await user.click(save())
    expect(await screen.findByText('Listado')).toBeVisible()
    expect(service.saveDish).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String), isNew: true, photo: resized,
      input: { name: 'Locro', description: 'Con chorizo', price: 6500, maxSides: 1, allowsExtra: false, sideIds: ['papa'] },
    })
  })

  it('edita un plato partiendo de lo que tiene cargado', async () => {
    const user = renderAt('/menu/platos/picante')
    const price = await screen.findByLabelText('Precio')
    expect(screen.getByLabelText('Nombre')).toHaveValue('Picante')
    expect(screen.getByRole('checkbox', { name: 'Arroz' })).toBeChecked()
    expect(screen.queryByRole('checkbox', { name: 'Chuño' })).not.toBeInTheDocument()
    await user.clear(price)
    await user.type(price, '5500')
    await user.click(save())
    expect(service.saveDish).toHaveBeenCalledWith({
      id: 'picante', isNew: false, photo: null,
      input: { name: 'Picante', description: 'De pollo', price: 5500, maxSides: 2, allowsExtra: true, sideIds: ['arroz', 'papa'] },
    })
  })

  it('no deja marcar más guarniciones que las que lleva el plato', async () => {
    const user = renderAt('/menu/platos/picante')
    expect(await screen.findByRole('checkbox', { name: 'Ensalada' })).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: 'Una' }))
    await user.click(save())
    expect(service.saveDish.mock.calls[0][0].input).toMatchObject({ maxSides: 1, sideIds: ['arroz'] })
  })

  it('un plato sin guarniciones no guarda las que estaban marcadas', async () => {
    const user = renderAt('/menu/platos/picante')
    await user.click(await screen.findByRole('radio', { name: 'No lleva' }))
    expect(screen.queryByRole('checkbox', { name: 'Arroz' })).not.toBeInTheDocument()
    await user.click(save())
    expect(service.saveDish.mock.calls[0][0].input).toMatchObject({ maxSides: 0, sideIds: [] })
  })

  it('el precio no acepta letras', async () => {
    const user = renderAt('/menu/platos/nuevo')
    const price = await screen.findByLabelText('Precio')
    await user.type(price, 'abc6.5e00')
    expect(price).toHaveValue('6.500')
  })

  it('un archivo que no es una foto se rechaza', async () => {
    renderAt('/menu/platos/nuevo')
    const user = userEvent.setup({ applyAccept: false })
    await user.upload(await screen.findByLabelText('Foto'), new File(['x'], 'lista.pdf', { type: 'application/pdf' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/JPG, PNG o WebP/)
    expect(photo.resizePhoto).not.toHaveBeenCalled()
  })

  it('un precio mal escrito se explica y no se envía', async () => {
    const user = renderAt('/menu/platos/picante')
    const price = await screen.findByLabelText('Precio')
    await user.clear(price)
    await user.type(price, '4.5')
    await user.click(save())
    expect(screen.getByRole('alert')).toHaveTextContent(/precio/)
    expect(service.saveDish).not.toHaveBeenCalled()
  })

  it('si falla el guardado conserva lo escrito y reintenta con el mismo id', async () => {
    service.saveDish.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const user = renderAt('/menu/platos/nuevo')
    await user.type(await screen.findByLabelText('Nombre'), 'Locro')
    await user.type(screen.getByLabelText('Precio'), '6500')
    await user.click(screen.getByRole('radio', { name: 'No lleva' }))
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sin conexión/)
    expect(screen.getByLabelText('Nombre')).toHaveValue('Locro')
    await user.click(save())
    await waitFor(() => expect(service.saveDish).toHaveBeenCalledTimes(2))
    expect(service.saveDish.mock.calls[1][0].id).toBe(service.saveDish.mock.calls[0][0].id)
  })

  it('una foto que no se puede leer se avisa', async () => {
    vi.mocked(photo.resizePhoto).mockRejectedValue(new Error('formato'))
    const user = renderAt('/menu/platos/nuevo')
    await user.upload(await screen.findByLabelText('Foto'), new File(['x'], 'foto.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/foto/)
  })

  it('borrar pide confirmación', async () => {
    const user = renderAt('/menu/platos/picante')
    await user.click(await screen.findByRole('button', { name: 'Borrar plato' }))
    expect(service.archiveDish).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    expect(service.archiveDish).toHaveBeenCalledWith('picante')
    expect(await screen.findByText('Listado')).toBeVisible()
  })

  it('avisa si el plato ya no está', async () => {
    renderAt('/menu/platos/otro')
    expect(await screen.findByText('Este plato ya no está en el menú.')).toBeVisible()
  })
})

describe('formulario de guarniciones', () => {
  it('crea una guarnición extra', async () => {
    const user = renderAt('/menu/guarniciones/nueva')
    await user.type(await screen.findByLabelText('Nombre'), 'Mote')
    await user.click(screen.getByRole('checkbox', { name: /extra/ }))
    await user.click(save())
    expect(service.saveSide).toHaveBeenCalledWith({ id: expect.any(String), isNew: true, name: 'Mote', isExtra: true })
    expect(await screen.findByText('Listado')).toBeVisible()
  })

  it('edita y rechaza un nombre repetido', async () => {
    const user = renderAt('/menu/guarniciones/papa')
    const name = await screen.findByLabelText('Nombre')
    await user.clear(name)
    await user.type(name, 'arroz')
    await user.click(save())
    expect(screen.getByRole('alert')).toHaveTextContent(/Ya hay/)
    await user.clear(name)
    await user.type(name, 'Papa frita')
    await user.click(save())
    expect(service.saveSide).toHaveBeenCalledExactlyOnceWith({ id: 'papa', isNew: false, name: 'Papa frita', isExtra: false })
  })

  it('borra con confirmación', async () => {
    const user = renderAt('/menu/guarniciones/papa')
    await user.click(await screen.findByRole('button', { name: 'Borrar guarnición' }))
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    expect(service.archiveSide).toHaveBeenCalledWith('papa')
  })
})
