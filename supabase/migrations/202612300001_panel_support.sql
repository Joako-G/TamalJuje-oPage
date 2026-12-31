-- What the admin panel needs from the database: staff names, the extra side in
-- staff orders, and a service date that follows the local calendar.
-- See docs/SDD_V2.md sections 6.3, 7.2 and 12, and odd/tasks/f2-panel.md.

-- 1. Staff names for the order card.
-- staff_members is readable only by its own row or by an ADMIN, so a PEDIDOS could not
-- see who is preparing an order. This exposes the name and nothing else. Inactive
-- members are included because old orders still point at them.
create or replace function public.staff_directory()
returns table(user_id uuid, display_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_active_staff(auth.uid()) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  return query select s.user_id, s.display_name from public.staff_members s;
end;
$$;

revoke all on function public.staff_directory() from public, anon;
grant execute on function public.staff_directory() to authenticated;

-- 2. The database runs in UTC, so CURRENT_DATE stamped every order taken in Jujuy after
-- 21:00 with the next day.
alter table public.orders
  alter column service_date set default (now() at time zone 'America/Argentina/Jujuy')::date;

-- 3. Which side is an extra. Until now each app recognized it on its own: a hardcoded id
-- in the Expo app and the name in the public web.
alter table public.sides add column if not exists is_extra boolean not null default false;
update public.sides set is_extra = true where lower(name) = 'chuño';

-- 4. Order items accept an optional extra_side_id. The extra never changes the price.
-- Web orders reject it: the Edge Function forwards the items as they come and the public
-- web does not offer it.
create or replace function private.create_order(
  p_source text, p_idempotency_key uuid, p_customer_name text, p_customer_lastname text,
  p_phone text, p_consent boolean, p_notes text, p_items jsonb, p_payment_status text,
  p_actor uuid, p_order_channel text, p_payment_method text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order_id uuid; v_item jsonb; v_item_id uuid; v_dish public.dishes%rowtype; v_side_id uuid; v_side public.sides%rowtype; v_side_ids uuid[]; v_qty integer; v_extra_id uuid;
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
        select * into v_side from public.sides where id=v_side_id and not is_extra and is_available and archived_at is null;
        if not found then raise exception 'Guarnición no disponible' using errcode='22023'; end if;
        insert into public.order_item_sides(order_item_id,side_id,side_name,kind,position)
        values(v_item_id,v_side.id,v_side.name,'STANDARD',array_position(v_side_ids,v_side_id));
      end loop;
      update public.order_items set side_id_1=v_side_ids[1], side_name_1=(select name from public.sides where id=v_side_ids[1]), side_id_2=v_side_ids[2], side_name_2=(select name from public.sides where id=v_side_ids[2]) where id=v_item_id;
    end if;
    v_extra_id := (v_item->>'extra_side_id')::uuid;
    if v_extra_id is not null then
      if p_source='WEB' or not v_dish.allows_extra_side then raise exception 'El plato no admite guarnición extra' using errcode='22023'; end if;
      select * into v_side from public.sides where id=v_extra_id and is_extra and is_available and archived_at is null;
      if not found then raise exception 'Guarnición extra no disponible' using errcode='22023'; end if;
      insert into public.order_item_sides(order_item_id,side_id,side_name,kind,position) values(v_item_id,v_side.id,v_side.name,'EXTRA',1);
      update public.order_items set extra_side_id=v_side.id, extra_side_name=v_side.name where id=v_item_id;
    end if;
  end loop;
  return private.order_response(v_order_id);
end;
$$;
