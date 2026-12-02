-- Secure ordering foundation. Additive where mobile compatibility requires it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.staff_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.staff_members (user_id, display_name)
select id, coalesce(nullif(raw_user_meta_data ->> 'display_name', ''), split_part(email, '@', 1), 'Operador')
from auth.users
on conflict (user_id) do nothing;

create or replace function private.is_active_staff(p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.staff_members s where s.user_id = p_user_id and s.active);
$$;
revoke all on function private.is_active_staff(uuid) from public;
grant execute on function private.is_active_staff(uuid) to authenticated, service_role;

alter table public.dishes
  add column if not exists side_selection text not null default 'REQUIRED',
  add column if not exists max_standard_sides smallint not null default 2,
  add column if not exists archived_at timestamptz,
  add column if not exists created_by uuid references auth.users(id),
  add column if not exists updated_by uuid references auth.users(id),
  add column if not exists updated_at timestamptz not null default now();
alter table public.dishes alter column enabled set not null;
alter table public.dishes alter column menu_day set not null;
alter table public.dishes alter column allows_extra_side set not null;
alter table public.dishes drop constraint if exists dishes_price_nonnegative;
alter table public.dishes add constraint dishes_price_nonnegative check (price >= 0);
alter table public.dishes drop constraint if exists dishes_side_selection_valid;
alter table public.dishes add constraint dishes_side_selection_valid check (
  (side_selection = 'NONE' and max_standard_sides = 0) or
  (side_selection = 'REQUIRED' and max_standard_sides between 1 and 2)
);
update public.dishes d set side_selection = 'NONE', max_standard_sides = 0
where not exists (select 1 from public.dish_sides ds where ds.dish_id = d.id);

alter table public.sides
  add column if not exists archived_at timestamptz,
  add column if not exists created_by uuid references auth.users(id),
  add column if not exists updated_by uuid references auth.users(id),
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
alter table public.sides alter column is_available set not null;

delete from public.dish_sides a using public.dish_sides b
where a.ctid < b.ctid and a.dish_id = b.dish_id and a.side_id = b.side_id;
alter table public.dish_sides alter column dish_id set not null;
alter table public.dish_sides alter column side_id set not null;
alter table public.dish_sides alter column is_default set not null;
create unique index if not exists dish_sides_dish_side_uidx on public.dish_sides(dish_id, side_id);
create index if not exists dish_sides_dish_idx on public.dish_sides(dish_id);
create index if not exists dish_sides_side_idx on public.dish_sides(side_id);

alter table public.orders alter column status type text using status::text;
alter table public.orders alter column payment_status type text using payment_status::text;
alter table public.orders
  add column if not exists source text not null default 'MOBILE',
  add column if not exists customer_phone_e164 text,
  add column if not exists whatsapp_consent boolean not null default false,
  add column if not exists whatsapp_consent_at timestamptz,
  add column if not exists idempotency_key uuid,
  add column if not exists notes text,
  add column if not exists service_date date not null default current_date,
  add column if not exists expires_at timestamptz,
  add column if not exists created_by uuid references auth.users(id),
  add column if not exists confirmed_by uuid references auth.users(id),
  add column if not exists updated_by uuid references auth.users(id),
  add column if not exists updated_at timestamptz not null default now();
alter table public.orders alter column status set default 'EN_PREPARACION';
alter table public.orders alter column status set not null;
alter table public.orders alter column payment_status set default 'PENDIENTE';
alter table public.orders alter column payment_status set not null;
alter table public.orders alter column total set default 0;
alter table public.orders alter column total set not null;
alter table public.orders drop constraint if exists orders_status_valid;
alter table public.orders add constraint orders_status_valid check (status in (
  'PENDIENTE_CONFIRMACION','CONFIRMADO','EN_PREPARACION','LISTO','ENTREGADO','CANCELADO','RECHAZADO','EXPIRADO'));
alter table public.orders drop constraint if exists orders_payment_status_valid;
alter table public.orders add constraint orders_payment_status_valid check (payment_status in ('PENDIENTE','PAGADO','ANULADO'));
alter table public.orders drop constraint if exists orders_source_valid;
alter table public.orders add constraint orders_source_valid check (source in ('WEB','MOBILE'));
alter table public.orders drop constraint if exists orders_phone_valid;
alter table public.orders add constraint orders_phone_valid check (
  customer_phone_e164 is null or customer_phone_e164 ~ '^\+[1-9][0-9]{7,14}$');
create unique index if not exists orders_idempotency_uidx on public.orders(idempotency_key) where idempotency_key is not null;
create index if not exists orders_service_status_idx on public.orders(service_date desc, status);
create index if not exists orders_created_at_idx on public.orders(created_at desc);

alter table public.order_items
  add column if not exists dish_name text,
  add column if not exists unit_price numeric;
update public.order_items oi set
  dish_name = coalesce(oi.dish_name, d.name),
  unit_price = coalesce(oi.unit_price, oi.price)
from public.dishes d where d.id = oi.dish_id;
alter table public.order_items alter column order_id set not null;
alter table public.order_items alter column dish_id set not null;
alter table public.order_items alter column dish_name set not null;
alter table public.order_items alter column unit_price set not null;
alter table public.order_items drop constraint if exists order_items_quantity_positive;
alter table public.order_items add constraint order_items_quantity_positive check (quantity > 0);
alter table public.order_items drop constraint if exists order_items_prices_nonnegative;
alter table public.order_items add constraint order_items_prices_nonnegative check (unit_price >= 0 and price >= 0 and subtotal >= 0);
create index if not exists order_items_order_idx on public.order_items(order_id);
create index if not exists order_items_dish_idx on public.order_items(dish_id);
create index if not exists order_items_side_1_idx on public.order_items(side_id_1) where side_id_1 is not null;
create index if not exists order_items_side_2_idx on public.order_items(side_id_2) where side_id_2 is not null;
create index if not exists order_items_extra_side_idx on public.order_items(extra_side_id) where extra_side_id is not null;

create table if not exists public.order_item_sides (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  side_id uuid references public.sides(id) on delete set null,
  side_name text not null,
  kind text not null check (kind in ('STANDARD','EXTRA')),
  position smallint not null check (position between 1 and 2),
  created_at timestamptz not null default now(),
  unique(order_item_id, kind, position)
);
create index if not exists order_item_sides_item_idx on public.order_item_sides(order_item_id);
create index if not exists order_item_sides_side_idx on public.order_item_sides(side_id) where side_id is not null;

insert into public.order_item_sides(order_item_id, side_id, side_name, kind, position)
select id, side_id_1, side_name_1, 'STANDARD', 1 from public.order_items where side_name_1 is not null
on conflict (order_item_id, kind, position) do nothing;
insert into public.order_item_sides(order_item_id, side_id, side_name, kind, position)
select id, side_id_2, side_name_2, 'STANDARD', 2 from public.order_items where side_name_2 is not null
on conflict (order_item_id, kind, position) do nothing;
insert into public.order_item_sides(order_item_id, side_id, side_name, kind, position)
select id, extra_side_id, extra_side_name, 'EXTRA', 1 from public.order_items where extra_side_name is not null
on conflict (order_item_id, kind, position) do nothing;

create table if not exists public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists order_status_history_order_idx on public.order_status_history(order_id, created_at desc);

create table if not exists private.public_reservation_rate_limits (
  fingerprint text not null,
  window_start timestamptz not null,
  request_count integer not null default 1,
  primary key(fingerprint, window_start)
);

create or replace function private.set_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;
create or replace function private.authorize_order_item() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_dish public.dishes%rowtype;
begin
  if tg_op = 'INSERT' then
    select * into v_dish from public.dishes where id = new.dish_id;
    if not found then raise exception 'Plato inexistente' using errcode='23503'; end if;
    new.dish_name := v_dish.name; new.unit_price := v_dish.price; new.price := v_dish.price;
  else
    new.dish_id := old.dish_id; new.dish_name := old.dish_name;
    new.unit_price := old.unit_price; new.price := old.unit_price;
  end if;
  new.subtotal := new.unit_price * new.quantity;
  return new;
end; $$;
create or replace function private.protect_order_total() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.total := 0;
  elsif new.total is distinct from old.total and pg_trigger_depth() < 2 then new.total := old.total;
  end if;
  return new;
end; $$;
create or replace function private.recalculate_order_total() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_order_id uuid := coalesce(new.order_id, old.order_id);
begin
  update public.orders set total = coalesce((select sum(subtotal) from public.order_items where order_id=v_order_id),0), updated_at=now()
  where id=v_order_id;
  return coalesce(new, old);
end; $$;

drop trigger if exists dishes_updated_at on public.dishes;
create trigger dishes_updated_at before update on public.dishes for each row execute function private.set_updated_at();
drop trigger if exists sides_updated_at on public.sides;
create trigger sides_updated_at before update on public.sides for each row execute function private.set_updated_at();
drop trigger if exists staff_updated_at on public.staff_members;
create trigger staff_updated_at before update on public.staff_members for each row execute function private.set_updated_at();
drop trigger if exists order_items_authoritative_price on public.order_items;
create trigger order_items_authoritative_price before insert or update on public.order_items for each row execute function private.authorize_order_item();
drop trigger if exists orders_protect_total on public.orders;
create trigger orders_protect_total before insert or update on public.orders for each row execute function private.protect_order_total();
drop trigger if exists order_items_recalculate_total on public.order_items;
create trigger order_items_recalculate_total after insert or update or delete on public.order_items for each row execute function private.recalculate_order_total();

create or replace function private.order_response(p_order_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'status', o.status, 'payment_status', o.payment_status,
    'total', o.total, 'source', o.source,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'dish_id', i.dish_id, 'dish_name', i.dish_name, 'quantity', i.quantity,
      'unit_price', i.unit_price, 'subtotal', i.subtotal,
      'sides', coalesce((select jsonb_agg(jsonb_build_object('id', s.side_id, 'name', s.side_name, 'kind', s.kind, 'position', s.position) order by s.kind desc, s.position)
                         from public.order_item_sides s where s.order_item_id=i.id), '[]'::jsonb)
    ) order by i.id) from public.order_items i where i.order_id=o.id), '[]'::jsonb)
  ) from public.orders o where o.id=p_order_id;
$$;

create or replace function private.create_order(
  p_source text, p_idempotency_key uuid, p_customer_name text, p_customer_lastname text,
  p_phone text, p_consent boolean, p_notes text, p_items jsonb, p_payment_status text, p_actor uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order_id uuid; v_item jsonb; v_item_id uuid; v_dish public.dishes%rowtype; v_side_id uuid; v_side public.sides%rowtype; v_side_ids uuid[]; v_qty integer;
begin
  if p_idempotency_key is null then raise exception 'Falta idempotency_key' using errcode='22023'; end if;
  select id into v_order_id from public.orders where idempotency_key=p_idempotency_key;
  if found then return private.order_response(v_order_id); end if;
  if char_length(btrim(p_customer_name)) not between 2 and 80 or char_length(btrim(p_customer_lastname)) not between 2 and 80 then raise exception 'Nombre inválido' using errcode='22023'; end if;
  if p_source='WEB' and (p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' or not p_consent) then raise exception 'Teléfono o consentimiento inválido' using errcode='22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then raise exception 'Pedido vacío o demasiado grande' using errcode='22023'; end if;
  insert into public.orders(customer_name, customer_lastname, total, status, payment_status, source, customer_phone_e164, whatsapp_consent, whatsapp_consent_at, idempotency_key, notes, expires_at, created_by)
  values(btrim(p_customer_name), btrim(p_customer_lastname), 0, case when p_source='WEB' then 'PENDIENTE_CONFIRMACION' else 'EN_PREPARACION' end,
    p_payment_status, p_source, p_phone, p_consent, case when p_consent then now() end, p_idempotency_key, nullif(btrim(p_notes),''), case when p_source='WEB' then now()+interval '30 minutes' end, p_actor)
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
end; $$;

create or replace function public.create_web_reservation(p_idempotency_key uuid,p_customer_name text,p_customer_lastname text,p_customer_phone_e164 text,p_whatsapp_consent boolean,p_notes text,p_items jsonb)
returns jsonb language sql security definer set search_path = '' as $$
  select private.create_order('WEB',p_idempotency_key,p_customer_name,p_customer_lastname,p_customer_phone_e164,p_whatsapp_consent,p_notes,p_items,'PENDIENTE',null);
$$;
create or replace function public.create_staff_order(p_idempotency_key uuid,p_customer_name text,p_customer_lastname text,p_customer_phone_e164 text,p_whatsapp_consent boolean,p_notes text,p_items jsonb,p_paid boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_active_staff(auth.uid()) then raise exception 'Acceso denegado' using errcode='42501'; end if;
  return private.create_order('MOBILE',p_idempotency_key,p_customer_name,p_customer_lastname,p_customer_phone_e164,p_whatsapp_consent,p_notes,p_items,case when p_paid then 'PAGADO' else 'PENDIENTE' end,auth.uid());
end; $$;

create or replace function public.transition_order_status(p_order_id uuid,p_new_status text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  if not private.is_active_staff(auth.uid()) then raise exception 'Acceso denegado' using errcode='42501'; end if;
  select status into v_old from public.orders where id=p_order_id for update;
  if not found then raise exception 'Pedido inexistente' using errcode='P0002'; end if;
  if not ((v_old='PENDIENTE_CONFIRMACION' and p_new_status in ('CONFIRMADO','RECHAZADO','EXPIRADO')) or (v_old='CONFIRMADO' and p_new_status in ('EN_PREPARACION','CANCELADO')) or (v_old='EN_PREPARACION' and p_new_status in ('LISTO','CANCELADO')) or (v_old='LISTO' and p_new_status in ('ENTREGADO','CANCELADO'))) then raise exception 'Transición inválida' using errcode='22023'; end if;
  update public.orders set status=p_new_status, confirmed_by=case when p_new_status='CONFIRMADO' then auth.uid() else confirmed_by end, updated_by=auth.uid(), updated_at=now() where id=p_order_id;
  return private.order_response(p_order_id);
end; $$;
create or replace function public.set_manual_payment_status(p_order_id uuid,p_payment_status text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_active_staff(auth.uid()) then raise exception 'Acceso denegado' using errcode='42501'; end if;
  if p_payment_status not in ('PENDIENTE','PAGADO','ANULADO') then raise exception 'Estado de pago inválido' using errcode='22023'; end if;
  update public.orders set payment_status=p_payment_status,updated_by=auth.uid(),updated_at=now() where id=p_order_id;
  if not found then raise exception 'Pedido inexistente' using errcode='P0002'; end if;
  return private.order_response(p_order_id);
end; $$;
create or replace function public.expire_pending_reservations() returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if auth.role()<>'service_role' and not private.is_active_staff(auth.uid()) then raise exception 'Acceso denegado' using errcode='42501'; end if;
  with changed as (update public.orders set status='EXPIRADO',updated_at=now() where status='PENDIENTE_CONFIRMACION' and expires_at<now() returning id)
  select count(*) into v_count from changed; return v_count;
end; $$;
create or replace function public.consume_public_reservation_rate_limit(p_fingerprint text,p_limit integer default 10) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_count integer; v_window timestamptz:=date_trunc('hour',now());
begin
  insert into private.public_reservation_rate_limits(fingerprint,window_start,request_count) values(p_fingerprint,v_window,1)
  on conflict(fingerprint,window_start) do update set request_count=private.public_reservation_rate_limits.request_count+1 returning request_count into v_count;
  delete from private.public_reservation_rate_limits where window_start<now()-interval '48 hours';
  return v_count<=greatest(1,least(p_limit,100));
end; $$;

revoke all on function public.create_web_reservation(uuid,text,text,text,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.create_web_reservation(uuid,text,text,text,boolean,text,jsonb) to service_role;
revoke all on function public.consume_public_reservation_rate_limit(text,integer) from public,anon,authenticated;
grant execute on function public.consume_public_reservation_rate_limit(text,integer) to service_role;
revoke all on function public.create_staff_order(uuid,text,text,text,boolean,text,jsonb,boolean) from public,anon;
grant execute on function public.create_staff_order(uuid,text,text,text,boolean,text,jsonb,boolean) to authenticated;
revoke all on function public.transition_order_status(uuid,text) from public,anon;
grant execute on function public.transition_order_status(uuid,text) to authenticated;
revoke all on function public.set_manual_payment_status(uuid,text) from public,anon;
grant execute on function public.set_manual_payment_status(uuid,text) to authenticated;
grant execute on function public.expire_pending_reservations() to authenticated,service_role;

do $$ declare p record; begin
  for p in select schemaname,tablename,policyname from pg_policies where schemaname='public' and tablename in ('dishes','sides','dish_sides','orders','order_items','staff_members','order_item_sides','order_status_history') loop
    execute format('drop policy if exists %I on %I.%I',p.policyname,p.schemaname,p.tablename);
  end loop;
end $$;
alter table public.staff_members enable row level security;
alter table public.order_item_sides enable row level security;
alter table public.order_status_history enable row level security;
create policy catalog_dishes_anon_read on public.dishes for select to anon using(enabled and menu_day and archived_at is null);
create policy catalog_sides_anon_read on public.sides for select to anon using(is_available and archived_at is null);
create policy catalog_dish_sides_anon_read on public.dish_sides for select to anon using(exists(select 1 from public.dishes d where d.id=dish_id and d.enabled and d.menu_day and d.archived_at is null));
create policy staff_members_self_read on public.staff_members for select to authenticated using(user_id=(select auth.uid()));
create policy dishes_staff_all on public.dishes for all to authenticated using(private.is_active_staff()) with check(private.is_active_staff());
create policy sides_staff_all on public.sides for all to authenticated using(private.is_active_staff()) with check(private.is_active_staff());
create policy dish_sides_staff_all on public.dish_sides for all to authenticated using(private.is_active_staff()) with check(private.is_active_staff());
create policy orders_staff_all on public.orders for all to authenticated using(private.is_active_staff()) with check(private.is_active_staff());
create policy order_items_staff_all on public.order_items for all to authenticated using(private.is_active_staff()) with check(private.is_active_staff());
create policy order_item_sides_staff_all on public.order_item_sides for all to authenticated using(private.is_active_staff()) with check(private.is_active_staff());
create policy order_history_staff_read on public.order_status_history for select to authenticated using(private.is_active_staff());

update storage.buckets set public=true,file_size_limit=3145728,allowed_mime_types=array['image/jpeg','image/png','image/webp'] where id='dishes';
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname='storage' and tablename='objects' loop execute format('drop policy if exists %I on storage.objects',p.policyname); end loop;
end $$;
create policy dishes_storage_staff_insert on storage.objects for insert to authenticated with check(bucket_id='dishes' and private.is_active_staff());
create policy dishes_storage_staff_update on storage.objects for update to authenticated using(bucket_id='dishes' and private.is_active_staff()) with check(bucket_id='dishes' and private.is_active_staff());
create policy dishes_storage_staff_delete on storage.objects for delete to authenticated using(bucket_id='dishes' and private.is_active_staff());

grant select on public.dishes,public.sides,public.dish_sides to anon;
grant select,insert,update,delete on public.dishes,public.sides,public.dish_sides,public.orders,public.order_items,public.order_item_sides to authenticated;
grant select on public.staff_members,public.order_status_history to authenticated;
