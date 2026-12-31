import type { Catalog } from '../domain/catalog'
import { supabase } from '../lib/supabase'

export async function fetchCatalog(): Promise<Catalog> {
  const [dishes, sides] = await Promise.all([
    supabase
      .from('dishes')
      .select('id, name, price, enabled, menu_day, side_selection, max_standard_sides, allows_extra_side, dish_sides ( side_id, is_default )')
      .is('archived_at', null)
      .order('name'),
    supabase.from('sides').select('id, name, is_available, is_extra').is('archived_at', null).order('name'),
  ])
  if (dishes.error) throw dishes.error
  if (sides.error) throw sides.error

  return {
    dishes: dishes.data.map((dish) => ({
      id: dish.id,
      name: dish.name,
      price: dish.price,
      enabled: dish.enabled,
      menuDay: dish.menu_day,
      maxSides: dish.side_selection === 'REQUIRED' ? dish.max_standard_sides : 0,
      allowsExtra: dish.allows_extra_side,
      defaultSideIds: dish.dish_sides.filter((link) => link.is_default).map((link) => link.side_id),
    })),
    sides: sides.data.map((side) => ({
      id: side.id, name: side.name, isAvailable: side.is_available, isExtra: side.is_extra,
    })),
  }
}
