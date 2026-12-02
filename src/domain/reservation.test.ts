import { describe, expect, it } from 'vitest'
import { toReservationItems } from './reservation'
describe('toReservationItems', () => {
  it('envía IDs y cantidades sin precios manipulables', () => {
    const result = toReservationItems([{ id: 'dish-1', name: 'Tamal', description: '', price: 999999, enabled: true, image_url: '', menu_day: true, side_selection: 'REQUIRED', max_standard_sides: 2, quantity: 2, selectedSides: [{ id: 'side-1', name: 'Arroz', is_available: true }] }])
    expect(result).toEqual([{ dish_id: 'dish-1', quantity: 2, side_ids: ['side-1'] }])
    expect(result[0]).not.toHaveProperty('price')
  })
})
