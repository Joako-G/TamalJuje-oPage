-- Complete commercial audit trail: who created, charged, delivered and changed records.
alter table public.dish_sides
  add column if not exists created_by uuid references auth.users(id),
  add column if not exists updated_by uuid references auth.users(id),
  add column if not exists updated_at timestamptz not null default now();

alter table public.order_items
  add column if not exists created_by uuid references auth.users(id),
  add column if not exists updated_by uuid references auth.users(id),
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.orders
  add column if not exists last_status_changed_by uuid references auth.users(id),
  add column if not exists last_status_changed_at timestamptz,
  add column if not exists payment_updated_by uuid references auth.users(id),
  add column if not exists payment_updated_at timestamptz,
  add column if not exists sale_completed_by uuid references auth.users(id),
  add column if not exists sale_completed_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id),
  add column if not exists cancelled_at timestamptz;

alter table public.order_status_history
  add column if not exists reason text,
  add column if not exists source text not null default 'SYSTEM'
    check (source in ('WEB','MOBILE','SYSTEM'));

create table if not exists public.order_payment_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null check (to_status in ('PENDIENTE','PAGADO','ANULADO')),
  changed_by uuid references auth.users(id),
  source text not null default 'SYSTEM' check (source in ('WEB','MOBILE','SYSTEM')),
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists order_payment_history_order_idx
  on public.order_payment_history(order_id, created_at desc);

create or replace function private.set_business_audit_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, v_actor);
    new.updated_by := coalesce(new.updated_by, v_actor);
  else
    new.created_by := old.created_by;
    new.updated_by := coalesce(v_actor, new.updated_by, old.updated_by);
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create or replace function private.set_order_audit_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, v_actor);
    new.updated_by := coalesce(new.updated_by, v_actor);
    new.last_status_changed_by := coalesce(new.last_status_changed_by, v_actor);
    new.last_status_changed_at := coalesce(new.last_status_changed_at, now());
    new.payment_updated_by := coalesce(new.payment_updated_by, v_actor);
    new.payment_updated_at := coalesce(new.payment_updated_at, now());
  else
    new.created_by := old.created_by;
    new.updated_by := coalesce(v_actor, new.updated_by, old.updated_by);
    new.updated_at := now();
    if new.status is distinct from old.status then
      new.last_status_changed_by := v_actor;
      new.last_status_changed_at := now();
      if new.status = 'ENTREGADO' then
        new.sale_completed_by := v_actor;
        new.sale_completed_at := now();
      elsif new.status in ('CANCELADO','RECHAZADO','EXPIRADO') then
        new.cancelled_by := v_actor;
        new.cancelled_at := now();
      end if;
    end if;
    if new.payment_status is distinct from old.payment_status then
      new.payment_updated_by := v_actor;
      new.payment_updated_at := now();
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.record_order_audit_history()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_source text;
begin
  if tg_op = 'INSERT' then
    v_source := coalesce(new.source, 'SYSTEM');
    insert into public.order_status_history(order_id, from_status, to_status, changed_by, source)
    values(new.id, null, new.status, new.last_status_changed_by, v_source);
    insert into public.order_payment_history(order_id, from_status, to_status, changed_by, source)
    values(new.id, null, new.payment_status, new.payment_updated_by, v_source);
  else
    v_source := coalesce(new.source, old.source, 'SYSTEM');
    if new.status is distinct from old.status then
      insert into public.order_status_history(order_id, from_status, to_status, changed_by, source)
      values(new.id, old.status, new.status, new.last_status_changed_by, v_source);
    end if;
    if new.payment_status is distinct from old.payment_status then
      insert into public.order_payment_history(order_id, from_status, to_status, changed_by, source)
      values(new.id, old.payment_status, new.payment_status, new.payment_updated_by, v_source);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists dishes_business_audit on public.dishes;
create trigger dishes_business_audit before insert or update on public.dishes
for each row execute function private.set_business_audit_fields();
drop trigger if exists sides_business_audit on public.sides;
create trigger sides_business_audit before insert or update on public.sides
for each row execute function private.set_business_audit_fields();
drop trigger if exists dish_sides_business_audit on public.dish_sides;
create trigger dish_sides_business_audit before insert or update on public.dish_sides
for each row execute function private.set_business_audit_fields();
drop trigger if exists order_items_business_audit on public.order_items;
create trigger order_items_business_audit before insert or update on public.order_items
for each row execute function private.set_business_audit_fields();
drop trigger if exists orders_business_audit on public.orders;
create trigger orders_business_audit before insert or update on public.orders
for each row execute function private.set_order_audit_fields();
drop trigger if exists orders_business_audit_history on public.orders;
create trigger orders_business_audit_history after insert or update on public.orders
for each row execute function private.record_order_audit_history();

-- Establish an initial trace for orders created before audit history existed.
insert into public.order_status_history(order_id, from_status, to_status, changed_by, source, created_at)
select o.id, null, o.status, o.created_by, 'SYSTEM', o.created_at
from public.orders o
where not exists (select 1 from public.order_status_history h where h.order_id = o.id);
insert into public.order_payment_history(order_id, from_status, to_status, changed_by, source, created_at)
select o.id, null, o.payment_status, o.created_by, 'SYSTEM', o.created_at
from public.orders o
where not exists (select 1 from public.order_payment_history h where h.order_id = o.id);

alter table public.order_payment_history enable row level security;
create policy order_payment_history_staff_read on public.order_payment_history
for select to authenticated using (private.is_active_staff());
grant select on public.order_payment_history to authenticated;
