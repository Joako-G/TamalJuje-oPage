-- Staff can edit an order that is not ready yet and has not been charged.
-- See docs/SDD_V2.md section 7.3.

-- Counts the edits. The panel sends the one it opened, so two people editing at the same
-- time cannot overwrite each other.
alter table public.orders add column revision integer not null default 0;

-- Each edit, with the order as it was and as it ended up.
create table public.order_edit_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  changed_by uuid references auth.users(id),
  before jsonb not null,
  after jsonb not null,
  created_at timestamptz not null default now()
);
create index order_edit_history_order_idx on public.order_edit_history(order_id, created_at desc);
create index order_edit_history_changed_by_idx on public.order_edit_history(changed_by) where changed_by is not null;
alter table public.order_edit_history enable row level security;
create policy order_edit_history_staff_read on public.order_edit_history
  for select to authenticated using (private.is_active_staff());
revoke all on public.order_edit_history from anon, authenticated;
grant select on public.order_edit_history to authenticated;

-- One item, validated and priced from the catalog. Moved as it was out of create_order so
-- that creating and editing cannot end up with different rules.
create function private.add_order_item(p_order_id uuid, p_source text, p_item jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_item_id uuid; v_dish public.dishes%rowtype; v_side_id uuid; v_side public.sides%rowtype; v_side_ids uuid[]; v_qty integer; v_extra_id uuid;
begin
  v_qty := (p_item->>'quantity')::integer;
  if v_qty < 1 or v_qty > 50 then raise exception 'Cantidad inválida' using errcode='22023'; end if;
  select * into v_dish from public.dishes where id=(p_item->>'dish_id')::uuid and enabled and menu_day and archived_at is null;
  if not found then raise exception 'Plato no disponible' using errcode='22023'; end if;
  select coalesce(array_agg(distinct x::uuid), array[]::uuid[]) into v_side_ids from jsonb_array_elements_text(coalesce(p_item->'side_ids','[]'::jsonb)) x;
  if cardinality(v_side_ids) > v_dish.max_standard_sides or (v_dish.side_selection='REQUIRED' and cardinality(v_side_ids)<1) then raise exception 'Selección de guarniciones inválida' using errcode='22023'; end if;
  if cardinality(v_side_ids) <> jsonb_array_length(coalesce(p_item->'side_ids','[]'::jsonb)) then raise exception 'Guarniciones repetidas' using errcode='22023'; end if;
  insert into public.order_items(order_id,dish_id,quantity,price,subtotal,dish_name,unit_price) values(p_order_id,v_dish.id,v_qty,v_dish.price,v_dish.price*v_qty,v_dish.name,v_dish.price) returning id into v_item_id;
  if cardinality(v_side_ids)>0 then
    for v_side_id in select unnest(v_side_ids) loop
      select * into v_side from public.sides where id=v_side_id and not is_extra and is_available and archived_at is null;
      if not found then raise exception 'Guarnición no disponible' using errcode='22023'; end if;
      insert into public.order_item_sides(order_item_id,side_id,side_name,kind,position)
      values(v_item_id,v_side.id,v_side.name,'STANDARD',array_position(v_side_ids,v_side_id));
    end loop;
    update public.order_items set side_id_1=v_side_ids[1], side_name_1=(select name from public.sides where id=v_side_ids[1]), side_id_2=v_side_ids[2], side_name_2=(select name from public.sides where id=v_side_ids[2]) where id=v_item_id;
  end if;
  v_extra_id := (p_item->>'extra_side_id')::uuid;
  if v_extra_id is not null then
    if p_source='WEB' or not v_dish.allows_extra_side then raise exception 'El plato no admite guarnición extra' using errcode='22023'; end if;
    select * into v_side from public.sides where id=v_extra_id and is_extra and is_available and archived_at is null;
    if not found then raise exception 'Guarnición extra no disponible' using errcode='22023'; end if;
    insert into public.order_item_sides(order_item_id,side_id,side_name,kind,position) values(v_item_id,v_side.id,v_side.name,'EXTRA',1);
    update public.order_items set extra_side_id=v_side.id, extra_side_name=v_side.name where id=v_item_id;
  end if;
end;
$$;

-- Same signature and rules as in 202612300001; only the item loop moved.
create or replace function private.create_order(
  p_source text, p_idempotency_key uuid, p_customer_name text, p_customer_lastname text,
  p_phone text, p_consent boolean, p_notes text, p_items jsonb, p_payment_status text,
  p_actor uuid, p_order_channel text, p_payment_method text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order_id uuid; v_item jsonb;
begin
  if p_idempotency_key is null then raise exception 'Falta idempotency_key' using errcode='22023'; end if;
  select id into v_order_id from public.orders where idempotency_key=p_idempotency_key;
  if found then return private.order_response(v_order_id); end if;
  if char_length(btrim(p_customer_name)) not between 2 and 80 or char_length(btrim(p_customer_lastname)) not between 2 and 80 then raise exception 'Nombre inválido' using errcode='22023'; end if;
  if p_source='WEB' and (p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' or not p_consent) then raise exception 'Teléfono o consentimiento inválido' using errcode='22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then raise exception 'Pedido vacío o demasiado grande' using errcode='22023'; end if;
  insert into public.orders(customer_name, customer_lastname, total, status, payment_status, source, order_channel, payment_method, customer_phone_e164, whatsapp_consent, whatsapp_consent_at, idempotency_key, notes, expires_at, created_by)
  values(btrim(p_customer_name), btrim(p_customer_lastname), 0, case when p_source='WEB' then 'PENDIENTE_CONFIRMACION' else 'CONFIRMADO' end,
    p_payment_status, p_source, p_order_channel, p_payment_method, p_phone, p_consent, case when p_consent then now() end, p_idempotency_key, nullif(btrim(p_notes),''), case when p_source='WEB' then now()+interval '30 minutes' end, p_actor)
  on conflict (idempotency_key) where idempotency_key is not null do nothing returning id into v_order_id;
  if v_order_id is null then select id into v_order_id from public.orders where idempotency_key=p_idempotency_key; return private.order_response(v_order_id); end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    perform private.add_order_item(v_order_id, p_source, v_item);
  end loop;
  return private.order_response(v_order_id);
end;
$$;

-- What an edit can change. The sides come from the item columns, which both the RPCs and the
-- old Expo app fill in.
create function private.order_snapshot(p_order_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'customer_name', o.customer_name, 'customer_lastname', o.customer_lastname,
    'customer_phone_e164', o.customer_phone_e164, 'notes', o.notes, 'total', o.total,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'dish_id', i.dish_id, 'dish_name', i.dish_name, 'quantity', i.quantity, 'unit_price', i.unit_price,
      'sides', to_jsonb(array_remove(array[i.side_name_1, i.side_name_2], null)), 'extra', i.extra_side_name) order by i.id)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.orders o where o.id = p_order_id;
$$;

revoke all on function private.add_order_item(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function private.order_snapshot(uuid) from public, anon, authenticated;

-- p_items is the whole order as it should end up. An element with "id" is an item that was
-- already there: it keeps its price, name and sides, and only its quantity can change. One
-- without "id" is new and follows the same rules as in a new order. Whatever is missing is
-- removed.
create function public.update_order(
  p_order_id uuid, p_revision integer, p_customer_name text, p_customer_lastname text,
  p_customer_phone_e164 text, p_notes text, p_items jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype; v_before jsonb; v_after jsonb; v_kept uuid[]; v_element jsonb; v_item public.order_items%rowtype; v_qty integer;
begin
  if not private.is_active_staff(auth.uid()) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  -- Same lock as the payment and the status changes, so neither can slip in halfway.
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido inexistente' using errcode = 'P0002';
  end if;
  if v_order.status not in ('PENDIENTE_CONFIRMACION', 'CONFIRMADO', 'EN_PREPARACION') then
    raise exception 'Solo se puede editar un pedido que todavía no está listo' using errcode = '22023';
  end if;
  if v_order.payment_status = 'PAGADO' then
    raise exception 'El pedido ya está cobrado. Corregir el cobro antes de editarlo.' using errcode = '22023';
  end if;
  if v_order.payment_status <> 'PENDIENTE' then
    raise exception 'Solo se puede editar un pedido sin cobrar' using errcode = '22023';
  end if;
  if p_revision is distinct from v_order.revision then
    raise exception 'El pedido cambió mientras se editaba. Volver a abrirlo.' using errcode = '55006';
  end if;

  if char_length(btrim(coalesce(p_customer_name, ''))) not between 2 and 80
     or char_length(btrim(coalesce(p_customer_lastname, ''))) not between 2 and 80 then
    raise exception 'Nombre inválido' using errcode = '22023';
  end if;
  -- A web order is confirmed by phone, so it cannot lose it.
  if p_customer_phone_e164 !~ '^\+[1-9][0-9]{7,14}$'
     or (p_customer_phone_e164 is null and v_order.source = 'WEB') then
    raise exception 'Teléfono inválido' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Pedido vacío o demasiado grande' using errcode = '22023';
  end if;

  select coalesce(array_agg((e->>'id')::uuid), array[]::uuid[]) into v_kept
    from jsonb_array_elements(p_items) e where e->>'id' is not null;
  if cardinality(v_kept) <> (select count(distinct k) from unnest(v_kept) k) then
    raise exception 'Ítems repetidos' using errcode = '22023';
  end if;

  v_before := private.order_snapshot(p_order_id);
  delete from public.order_items where order_id = p_order_id and id <> all(v_kept);

  for v_element in select value from jsonb_array_elements(p_items) loop
    if v_element->>'id' is null then
      perform private.add_order_item(p_order_id, 'MOBILE', v_element);
      continue;
    end if;
    select * into v_item from public.order_items
      where id = (v_element->>'id')::uuid and order_id = p_order_id;
    if not found then
      raise exception 'El ítem no pertenece al pedido' using errcode = '22023';
    end if;
    v_qty := (v_element->>'quantity')::integer;
    if v_qty is null or v_qty not between 1 and 50 then
      raise exception 'Cantidad inválida' using errcode = '22023';
    end if;
    -- What is already ordered stays even if it sold out, but more of it cannot be added.
    if v_qty > v_item.quantity then
      if not exists (select 1 from public.dishes
          where id = v_item.dish_id and enabled and menu_day and archived_at is null) then
        raise exception 'Plato no disponible' using errcode = '22023';
      end if;
      if exists (select 1 from public.sides
          where id in (v_item.side_id_1, v_item.side_id_2, v_item.extra_side_id)
            and (not is_available or archived_at is not null)) then
        raise exception 'Guarnición no disponible' using errcode = '22023';
      end if;
    end if;
    if v_qty <> v_item.quantity then
      update public.order_items set quantity = v_qty where id = v_item.id;
    end if;
  end loop;

  update public.orders
     set customer_name = btrim(p_customer_name), customer_lastname = btrim(p_customer_lastname),
         customer_phone_e164 = p_customer_phone_e164, notes = nullif(btrim(p_notes), '')
   where id = p_order_id;

  v_after := private.order_snapshot(p_order_id);
  if v_after is distinct from v_before then
    update public.orders set revision = revision + 1 where id = p_order_id;
    insert into public.order_edit_history(order_id, changed_by, before, after)
    values (p_order_id, auth.uid(), v_before, v_after);
  end if;
  return private.order_response(p_order_id);
end;
$$;

revoke all on function public.update_order(uuid, integer, text, text, text, text, jsonb) from public, anon;
grant execute on function public.update_order(uuid, integer, text, text, text, text, jsonb) to authenticated;
