-- Order preparation flow: who is preparing an order, how the customer ordered,
-- how it was paid, and the guards around taking and delivering it.
-- See docs/SDD_V2.md sections 5.2, 7, 7.1 and 8.

-- 1. New columns.
alter table public.orders
  add column if not exists prepared_by uuid references auth.users(id),
  add column if not exists prepared_at timestamptz,
  add column if not exists payment_method text,
  add column if not exists order_channel text not null default 'MOSTRADOR';

alter table public.orders drop constraint if exists orders_payment_method_valid;
alter table public.orders add constraint orders_payment_method_valid
  check (payment_method is null or payment_method in ('EFECTIVO', 'TRANSFERENCIA', 'MERCADOPAGO'));
alter table public.orders drop constraint if exists orders_order_channel_valid;
alter table public.orders add constraint orders_order_channel_valid
  check (order_channel in ('MOSTRADOR', 'WHATSAPP', 'WEB'));

-- order_channel is a business fact, source is which app wrote the row.
update public.orders set order_channel = 'WEB' where source = 'WEB' and order_channel <> 'WEB';

create index if not exists orders_prepared_by_idx
  on public.orders(prepared_by) where prepared_by is not null;

-- 2. An order is born CONFIRMADO with nobody assigned.
alter table public.orders alter column status set default 'CONFIRMADO';

-- 3. Give existing in-progress orders a responsible person before requiring one.
update public.orders o
   set prepared_by = coalesce(
         (select h.changed_by
            from public.order_status_history h
           where h.order_id = o.id and h.to_status = 'EN_PREPARACION' and h.changed_by is not null
           order by h.created_at desc
           limit 1),
         o.last_status_changed_by,
         o.created_by),
       prepared_at = coalesce(o.last_status_changed_at, o.created_at)
 where o.status = 'EN_PREPARACION' and o.prepared_by is null;

-- NOT VALID on purpose: orders from before Auth existed may have no actor to point at,
-- and failing the migration over historical rows helps nobody. New and updated rows are
-- checked, which is what closes the hole.
alter table public.orders drop constraint if exists orders_prepared_by_required;
alter table public.orders add constraint orders_prepared_by_required
  check (status <> 'EN_PREPARACION' or prepared_by is not null) not valid;

-- 4. Every RPC answers with order_response, so it has to carry the new columns.
-- Without them the panel would have to query the order again after every action it
-- takes. Adding keys does not break any existing reader.
create or replace function private.order_response(p_order_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'status', o.status, 'payment_status', o.payment_status,
    'total', o.total, 'source', o.source,
    'order_channel', o.order_channel, 'payment_method', o.payment_method,
    'prepared_by', o.prepared_by, 'prepared_at', o.prepared_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'dish_id', i.dish_id, 'dish_name', i.dish_name, 'quantity', i.quantity,
      'unit_price', i.unit_price, 'subtotal', i.subtotal,
      'sides', coalesce((select jsonb_agg(jsonb_build_object('id', s.side_id, 'name', s.side_name, 'kind', s.kind, 'position', s.position) order by s.kind desc, s.position)
                         from public.order_item_sides s where s.order_item_id=i.id), '[]'::jsonb)
    ) order by i.id) from public.order_items i where i.order_id=o.id), '[]'::jsonb)
  ) from public.orders o where o.id=p_order_id;
$$;

-- 5. Taking an order is one conditional update, per SDD v2 section 7.1.
-- Every path that reaches EN_PREPARACION goes through here, so there is no way to win
-- the race in the UI and lose it in the database.
create or replace function private.claim_order_row(p_order_id uuid, p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text; v_holder uuid;
begin
  update public.orders
     set status = 'EN_PREPARACION', prepared_by = p_actor, prepared_at = now()
   where id = p_order_id and status = 'CONFIRMADO' and prepared_by is null;
  if found then return; end if;

  select status, prepared_by into v_status, v_holder from public.orders where id = p_order_id;
  if not found then
    raise exception 'Pedido inexistente' using errcode = 'P0002';
  end if;
  if v_holder is not null then
    raise exception 'El pedido ya lo tomó otra persona' using errcode = '55006';
  end if;
  raise exception 'El pedido no está disponible para preparar' using errcode = '22023';
end;
$$;

create or replace function public.claim_order(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_active_staff(auth.uid()) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  perform private.claim_order_row(p_order_id, auth.uid());
  return private.order_response(p_order_id);
end;
$$;

create or replace function public.release_order(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_status text; v_holder uuid;
begin
  if not private.is_active_staff(auth.uid()) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  select status, prepared_by into v_status, v_holder
    from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido inexistente' using errcode = 'P0002';
  end if;
  if v_status <> 'EN_PREPARACION' then
    raise exception 'El pedido no está en preparación' using errcode = '22023';
  end if;
  if v_holder is distinct from auth.uid() and not private.has_staff_role('ADMIN') then
    raise exception 'Solo quien tomó el pedido o un ADMIN pueden liberarlo' using errcode = '42501';
  end if;

  update public.orders set status = 'CONFIRMADO', prepared_by = null, prepared_at = null
   where id = p_order_id;
  return private.order_response(p_order_id);
end;
$$;

create or replace function public.assign_order(p_order_id uuid, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_staff_role('ADMIN') then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if not private.is_active_staff(p_user_id) then
    raise exception 'El destinatario no es personal activo' using errcode = '22023';
  end if;

  update public.orders
     set status = 'EN_PREPARACION', prepared_by = p_user_id, prepared_at = now()
   where id = p_order_id and status in ('CONFIRMADO', 'EN_PREPARACION');
  if not found then
    raise exception 'El pedido no se puede reasignar en su estado actual' using errcode = '22023';
  end if;
  return private.order_response(p_order_id);
end;
$$;

revoke all on function public.claim_order(uuid) from public, anon;
revoke all on function public.release_order(uuid) from public, anon;
revoke all on function public.assign_order(uuid, uuid) from public, anon;
grant execute on function public.claim_order(uuid) to authenticated;
grant execute on function public.release_order(uuid) to authenticated;
grant execute on function public.assign_order(uuid, uuid) to authenticated;

-- 6. Order creation carries the channel and the payment method.
drop function if exists private.create_order(text, uuid, text, text, text, boolean, text, jsonb, text, uuid);
create function private.create_order(
  p_source text, p_idempotency_key uuid, p_customer_name text, p_customer_lastname text,
  p_phone text, p_consent boolean, p_notes text, p_items jsonb, p_payment_status text,
  p_actor uuid, p_order_channel text, p_payment_method text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order_id uuid; v_item jsonb; v_item_id uuid; v_dish public.dishes%rowtype; v_side_id uuid; v_side public.sides%rowtype; v_side_ids uuid[]; v_qty integer;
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
    v_qty := (v_item->>'quantity')::integer;
    if v_qty < 1 or v_qty > 50 then raise exception 'Cantidad inválida' using errcode='22023'; end if;
    select * into v_dish from public.dishes where id=(v_item->>'dish_id')::uuid and enabled and menu_day and archived_at is null;
    if not found then raise exception 'Plato no disponible' using errcode='22023'; end if;
    select coalesce(array_agg(distinct x::uuid), array[]::uuid[]) into v_side_ids from jsonb_array_elements_text(coalesce(v_item->'side_ids','[]'::jsonb)) x;
    if cardinality(v_side_ids) > v_dish.max_standard_sides or (v_dish.side_selection='REQUIRED' and cardinality(v_side_ids)<1) then raise exception 'Selección de guarniciones inválida' using errcode='22023'; end if;
    if cardinality(v_side_ids) <> jsonb_array_length(coalesce(v_item->'side_ids','[]'::jsonb)) then raise exception 'Guarniciones repetidas' using errcode='22023'; end if;
    insert into public.order_items(order_id,dish_id,quantity,price,subtotal,dish_name,unit_price) values(v_order_id,v_dish.id,v_qty,v_dish.price,v_dish.price*v_qty,v_dish.name,v_dish.price) returning id into v_item_id;
    if cardinality(v_side_ids)>0 then
      for v_side_id in select unnest(v_side_ids) loop
        select * into v_side from public.sides where id=v_side_id and is_available and archived_at is null;
        if not found then raise exception 'Guarnición no disponible' using errcode='22023'; end if;
        insert into public.order_item_sides(order_item_id,side_id,side_name,kind,position)
        values(v_item_id,v_side.id,v_side.name,'STANDARD',array_position(v_side_ids,v_side_id));
      end loop;
      update public.order_items set side_id_1=v_side_ids[1], side_name_1=(select name from public.sides where id=v_side_ids[1]), side_id_2=v_side_ids[2], side_name_2=(select name from public.sides where id=v_side_ids[2]) where id=v_item_id;
    end if;
  end loop;
  return private.order_response(v_order_id);
end;
$$;

create or replace function public.create_web_reservation(p_idempotency_key uuid,p_customer_name text,p_customer_lastname text,p_customer_phone_e164 text,p_whatsapp_consent boolean,p_notes text,p_items jsonb)
returns jsonb language sql security definer set search_path = '' as $$
  select private.create_order('WEB',p_idempotency_key,p_customer_name,p_customer_lastname,p_customer_phone_e164,p_whatsapp_consent,p_notes,p_items,'PENDIENTE',null,'WEB',null);
$$;

drop function if exists public.create_staff_order(uuid, text, text, text, boolean, text, jsonb, boolean);
create function public.create_staff_order(
  p_idempotency_key uuid, p_customer_name text, p_customer_lastname text,
  p_customer_phone_e164 text, p_whatsapp_consent boolean, p_notes text, p_items jsonb,
  p_paid boolean default false, p_order_channel text default 'MOSTRADOR',
  p_payment_method text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_active_staff(auth.uid()) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if p_order_channel not in ('MOSTRADOR', 'WHATSAPP') then
    raise exception 'Canal inválido para un pedido del personal' using errcode = '22023';
  end if;
  if p_paid and p_payment_method is null then
    raise exception 'Falta el método de pago' using errcode = '22023';
  end if;
  return private.create_order('MOBILE', p_idempotency_key, p_customer_name, p_customer_lastname,
    p_customer_phone_e164, p_whatsapp_consent, p_notes, p_items,
    case when p_paid then 'PAGADO' else 'PENDIENTE' end, auth.uid(),
    p_order_channel, p_payment_method);
end;
$$;

-- 7. Delivery needs the payment confirmed, and voiding a delivered order is an ADMIN call.
create or replace function public.transition_order_status(p_order_id uuid, p_new_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old text; v_payment text;
begin
  if not private.is_active_staff(auth.uid()) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  select status, payment_status into v_old, v_payment
    from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido inexistente' using errcode = 'P0002';
  end if;

  -- Taking the order shares the one conditional update, never a second path.
  if v_old = 'CONFIRMADO' and p_new_status = 'EN_PREPARACION' then
    perform private.claim_order_row(p_order_id, auth.uid());
    return private.order_response(p_order_id);
  end if;

  if not ((v_old = 'PENDIENTE_CONFIRMACION' and p_new_status in ('CONFIRMADO','RECHAZADO','EXPIRADO'))
       or (v_old = 'CONFIRMADO'             and p_new_status = 'CANCELADO')
       or (v_old = 'EN_PREPARACION'         and p_new_status in ('LISTO','CANCELADO'))
       or (v_old = 'LISTO'                  and p_new_status in ('ENTREGADO','CANCELADO'))
       or (v_old = 'ENTREGADO'              and p_new_status = 'CANCELADO')) then
    raise exception 'Transición inválida' using errcode = '22023';
  end if;

  if p_new_status = 'ENTREGADO' and v_payment <> 'PAGADO' and not private.has_staff_role('ADMIN') then
    raise exception 'No se puede entregar un pedido sin el pago confirmado' using errcode = '42501';
  end if;
  if v_old = 'ENTREGADO' and not private.has_staff_role('ADMIN') then
    raise exception 'Solo un ADMIN puede anular un pedido ya entregado' using errcode = '42501';
  end if;

  update public.orders
     set status = p_new_status,
         confirmed_by = case when p_new_status = 'CONFIRMADO' then auth.uid() else confirmed_by end,
         updated_by = auth.uid(), updated_at = now()
   where id = p_order_id;
  return private.order_response(p_order_id);
end;
$$;

-- 8. A paid order always says how it was paid, so the daily cash report can add up.
drop function if exists public.set_manual_payment_status(uuid, text);
create function public.set_manual_payment_status(
  p_order_id uuid, p_payment_status text, p_payment_method text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_method text;
begin
  if not private.is_active_staff(auth.uid()) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if p_payment_status not in ('PENDIENTE', 'PAGADO', 'ANULADO') then
    raise exception 'Estado de pago inválido' using errcode = '22023';
  end if;
  if p_payment_method is not null
     and p_payment_method not in ('EFECTIVO', 'TRANSFERENCIA', 'MERCADOPAGO') then
    raise exception 'Método de pago inválido' using errcode = '22023';
  end if;

  select coalesce(p_payment_method, payment_method) into v_method
    from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido inexistente' using errcode = 'P0002';
  end if;
  if p_payment_status = 'PAGADO' and v_method is null then
    raise exception 'Falta el método de pago' using errcode = '22023';
  end if;

  update public.orders
     set payment_status = p_payment_status, payment_method = v_method,
         updated_by = auth.uid(), updated_at = now()
   where id = p_order_id;
  return private.order_response(p_order_id);
end;
$$;

revoke all on function public.create_web_reservation(uuid,text,text,text,boolean,text,jsonb) from public, anon, authenticated;
grant execute on function public.create_web_reservation(uuid,text,text,text,boolean,text,jsonb) to service_role;
revoke all on function public.create_staff_order(uuid,text,text,text,boolean,text,jsonb,boolean,text,text) from public, anon;
grant execute on function public.create_staff_order(uuid,text,text,text,boolean,text,jsonb,boolean,text,text) to authenticated;
revoke all on function public.set_manual_payment_status(uuid,text,text) from public, anon;
grant execute on function public.set_manual_payment_status(uuid,text,text) to authenticated;
