import type { Catalog, DishInput } from '../domain/catalog'
import { supabase } from '../lib/supabase'

export async function fetchCatalog(): Promise<Catalog> {
  const [dishes, sides] = await Promise.all([
    supabase
      .from('dishes')
      .select('id, name, description, price, image_url, enabled, menu_day, side_selection, max_standard_sides, allows_extra_side, dish_sides ( side_id, is_default )')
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
      description: dish.description ?? '',
      price: dish.price,
      imageUrl: dish.image_url,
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
function assertUpdated(result: { data: { id: string }[] | null; error: { code: string } | null }) {
  // El mensaje de RLS al insertar está en inglés y nombra la tabla.
  const denied = result.error?.code === '42501'
  if (result.error && !denied) throw result.error
  if (denied || !result.data?.length) {
    throw Object.assign(new Error('No tiene permiso para cambiar el menú.'), { code: '42501' })
  }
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

/** Cada foto va a una dirección nueva, así nadie sigue viendo la anterior guardada en el navegador. */
async function uploadDishPhoto(dishId: string, photo: Blob): Promise<string> {
  const bucket = supabase.storage.from('dishes')
  const path = `${dishId}/${crypto.randomUUID()}.jpg`
  const { error } = await bucket.upload(path, photo, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (error) throw error
  return bucket.getPublicUrl(path).data.publicUrl
}

export interface DishToSave {
  id: string
  isNew: boolean
  input: DishInput
  photo: Blob | null
}

/**
 * Son varios pasos sin transacción, ordenados para que un corte no deje a la venta algo a
 * medias: el plato nuevo nace fuera del menú, y repetir el guardado completa lo que faltó.
 */
export async function saveDish({ id, isNew, input, photo }: DishToSave): Promise<void> {
  if (input.price === null) throw new Error('El plato no tiene precio.')
  const imageUrl = photo ? await uploadDishPhoto(id, photo) : null
  const values = {
    name: input.name,
    description: input.description,
    price: input.price,
    side_selection: input.maxSides > 0 ? 'REQUIRED' : 'NONE',
    max_standard_sides: input.maxSides,
    allows_extra_side: input.allowsExtra,
    // Sin foto nueva queda la que tenía, o la que pone la base por defecto.
    ...(imageUrl && { image_url: imageUrl }),
  }
  assertUpdated(isNew
    ? await supabase.from('dishes').upsert({ id, menu_day: false, ...values }).select('id')
    : await supabase.from('dishes').update(values).eq('id', id).select('id'))

  if (input.sideIds.length > 0) {
    assertUpdated(await supabase.from('dish_sides')
      .upsert(input.sideIds.map((sideId) => ({ dish_id: id, side_id: sideId, is_default: true })), { onConflict: 'dish_id,side_id' })
      .select('id'))
  }
  let unmarked = supabase.from('dish_sides').delete().eq('dish_id', id).eq('is_default', true)
  if (input.sideIds.length > 0) unmarked = unmarked.not('side_id', 'in', `(${input.sideIds.join(',')})`)
  const { error } = await unmarked
  if (error) throw error
}

export async function saveSide({ id, isNew, name, isExtra }: {
  id: string; isNew: boolean; name: string; isExtra: boolean
}): Promise<void> {
  const values = { name, is_extra: isExtra }
  assertUpdated(isNew
    ? await supabase.from('sides').upsert({ id, ...values }).select('id')
    : await supabase.from('sides').update(values).eq('id', id).select('id'))
}

/** Se archivan en vez de borrarse: los pedidos hechos apuntan a ellos y la base no deja borrarlos. */
export async function archiveDish(id: string): Promise<void> {
  assertUpdated(await supabase.from('dishes').update({ archived_at: new Date().toISOString() }).eq('id', id).select('id'))
}

export async function archiveSide(id: string): Promise<void> {
  assertUpdated(await supabase.from('sides').update({ archived_at: new Date().toISOString() }).eq('id', id).select('id'))
}
