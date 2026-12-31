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

/**
 * RLS no devuelve un error cuando bloquea una actualización: deja cero filas cambiadas.
 * Pedir la fila de vuelta convierte ese caso en un error visible.
 */
function assertUpdated(result: { data: { id: string }[] | null; error: unknown }) {
  if (result.error) throw result.error
  if (!result.data?.length) throw Object.assign(new Error('No tiene permiso para cambiar el menú.'), { code: '42501' })
}

export async function setDishEnabled(id: string, enabled: boolean): Promise<void> {
  assertUpdated(await supabase.from('dishes').update({ enabled }).eq('id', id).select('id'))
}

/** Descartable: la F4 reemplaza menu_day por el menú con fecha (SDD v2, sección 12.2). */
export async function setDishMenuDay(id: string, menuDay: boolean): Promise<void> {
  assertUpdated(await supabase.from('dishes').update({ menu_day: menuDay }).eq('id', id).select('id'))
}

export async function setSideAvailable(id: string, isAvailable: boolean): Promise<void> {
  assertUpdated(await supabase.from('sides').update({ is_available: isAvailable }).eq('id', id).select('id'))
}
