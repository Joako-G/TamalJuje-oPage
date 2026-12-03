-- Staff roles with real authorization in the database.
-- Replaces the flat "any active operator" model with three cumulative roles,
-- and the global three-operator cap with a cap of three active ADMIN.
-- See docs/SDD_V2.md sections 4 and 5.2.

-- 1. The role column.
alter table public.staff_members
  add column if not exists role text not null default 'PEDIDOS';
alter table public.staff_members drop constraint if exists staff_members_role_valid;
alter table public.staff_members add constraint staff_members_role_valid
  check (role in ('ADMIN', 'CATALOGO', 'PEDIDOS'));

-- 2. Preserve the access the current operators already have.
-- Before this migration every active operator could do everything, so they become
-- ADMIN. The cap is three, and 202607140001 bulk-inserted every auth user, so only
-- the three oldest are promoted; user_id breaks ties because that bulk insert gave
-- every row the same created_at. Review the resulting roles after applying this.
with ranked as (
  select user_id, row_number() over (order by created_at, user_id) as position
  from public.staff_members
  where active
)
update public.staff_members s
   set role = 'ADMIN'
  from ranked r
 where r.user_id = s.user_id and r.position <= 3;

-- 3. Cumulative role check. An unknown role resolves to rank zero and is rejected,
-- so a typo in a policy or an RPC denies access instead of granting it.
create or replace function private.staff_role_rank(p_role text)
returns smallint language sql immutable set search_path = '' as $$
  select (case p_role when 'ADMIN' then 3 when 'CATALOGO' then 2 when 'PEDIDOS' then 1 else 0 end)::smallint;
$$;

create or replace function private.has_staff_role(p_min_role text, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select private.staff_role_rank(p_min_role) > 0
     and exists (
       select 1 from public.staff_members s
       where s.user_id = p_user_id
         and s.active
         and private.staff_role_rank(s.role) >= private.staff_role_rank(p_min_role)
     );
$$;

revoke all on function private.staff_role_rank(text) from public;
revoke all on function private.has_staff_role(text, uuid) from public;
grant execute on function private.staff_role_rank(text) to authenticated, service_role;
grant execute on function private.has_staff_role(text, uuid) to authenticated, service_role;

-- 4. Three active ADMIN at most, and never zero.
-- The zero-ADMIN guard is not in the SDD: without it a single update can leave the
-- business with nobody able to administer roles, recoverable only with service_role.
drop trigger if exists staff_active_limit on public.staff_members;
drop function if exists private.enforce_active_staff_limit();

create or replace function private.enforce_admin_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_admins integer; v_subject uuid;
begin
  if tg_op = 'DELETE' then v_subject := old.user_id; else v_subject := new.user_id; end if;

  select count(*) into v_admins
  from public.staff_members
  where active and role = 'ADMIN' and user_id <> v_subject;

  if tg_op <> 'DELETE' and new.active and new.role = 'ADMIN' then
    v_admins := v_admins + 1;
  end if;

  if v_admins > 3 then
    raise exception 'Solo se permiten tres ADMIN activos' using errcode = '23514';
  end if;

  if tg_op <> 'INSERT'
     and old.active and old.role = 'ADMIN'
     and (tg_op = 'DELETE' or not (new.active and new.role = 'ADMIN'))
     and v_admins = 0 then
    raise exception 'Debe quedar al menos un ADMIN activo' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger staff_admin_quota
before insert or update or delete on public.staff_members
for each row execute function private.enforce_admin_quota();

-- 5. Enable row level security everywhere in public.
-- 202607140001 created policies for these tables but never enabled RLS on them, so a
-- from-scratch apply leaves the policies inert and every authenticated token able to
-- read any order. Enabling it is a no-op where it is already on.
alter table public.dishes enable row level security;
alter table public.sides enable row level security;
alter table public.dish_sides enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- 6. Catalog: every active operator reads it, only CATALOGO and above write it.
drop policy if exists dishes_staff_all on public.dishes;
drop policy if exists sides_staff_all on public.sides;
drop policy if exists dish_sides_staff_all on public.dish_sides;

create policy dishes_staff_read on public.dishes
  for select to authenticated using (private.is_active_staff());
create policy dishes_catalog_insert on public.dishes
  for insert to authenticated with check (private.has_staff_role('CATALOGO'));
create policy dishes_catalog_update on public.dishes
  for update to authenticated using (private.has_staff_role('CATALOGO'))
  with check (private.has_staff_role('CATALOGO'));
create policy dishes_catalog_delete on public.dishes
  for delete to authenticated using (private.has_staff_role('CATALOGO'));

create policy sides_staff_read on public.sides
  for select to authenticated using (private.is_active_staff());
create policy sides_catalog_insert on public.sides
  for insert to authenticated with check (private.has_staff_role('CATALOGO'));
create policy sides_catalog_update on public.sides
  for update to authenticated using (private.has_staff_role('CATALOGO'))
  with check (private.has_staff_role('CATALOGO'));
create policy sides_catalog_delete on public.sides
  for delete to authenticated using (private.has_staff_role('CATALOGO'));

create policy dish_sides_staff_read on public.dish_sides
  for select to authenticated using (private.is_active_staff());
create policy dish_sides_catalog_insert on public.dish_sides
  for insert to authenticated with check (private.has_staff_role('CATALOGO'));
create policy dish_sides_catalog_update on public.dish_sides
  for update to authenticated using (private.has_staff_role('CATALOGO'))
  with check (private.has_staff_role('CATALOGO'));
create policy dish_sides_catalog_delete on public.dish_sides
  for delete to authenticated using (private.has_staff_role('CATALOGO'));

-- 7. Staff administration belongs to ADMIN. Everyone keeps reading their own row,
-- which is how each app learns its own role.
drop policy if exists staff_members_self_read on public.staff_members;
create policy staff_members_self_read on public.staff_members
  for select to authenticated using (user_id = (select auth.uid()));
create policy staff_members_admin_read on public.staff_members
  for select to authenticated using (private.has_staff_role('ADMIN'));
create policy staff_members_admin_insert on public.staff_members
  for insert to authenticated with check (private.has_staff_role('ADMIN'));
create policy staff_members_admin_update on public.staff_members
  for update to authenticated using (private.has_staff_role('ADMIN'))
  with check (private.has_staff_role('ADMIN'));
create policy staff_members_admin_delete on public.staff_members
  for delete to authenticated using (private.has_staff_role('ADMIN'));

grant insert, update, delete on public.staff_members to authenticated;

-- 8. Dish images are catalog work.
drop policy if exists dishes_storage_staff_insert on storage.objects;
drop policy if exists dishes_storage_staff_update on storage.objects;
drop policy if exists dishes_storage_staff_delete on storage.objects;
create policy dishes_storage_catalog_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'dishes' and private.has_staff_role('CATALOGO'));
create policy dishes_storage_catalog_update on storage.objects
  for update to authenticated
  using (bucket_id = 'dishes' and private.has_staff_role('CATALOGO'))
  with check (bucket_id = 'dishes' and private.has_staff_role('CATALOGO'));
create policy dishes_storage_catalog_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'dishes' and private.has_staff_role('CATALOGO'));

-- 9. Changing a role is an audited ADMIN action.
-- The self-demotion guard is a guardrail, not a boundary: an ADMIN can also update the
-- table directly. The invariant that cannot be bypassed is the one in staff_admin_quota.
create or replace function public.set_staff_role(p_user_id uuid, p_role text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.staff_members;
begin
  if not private.has_staff_role('ADMIN') then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if p_role not in ('ADMIN', 'CATALOGO', 'PEDIDOS') then
    raise exception 'Rol inválido' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() and p_role <> 'ADMIN' then
    raise exception 'Un ADMIN no puede quitarse el rol a sí mismo' using errcode = '42501';
  end if;

  update public.staff_members set role = p_role
   where user_id = p_user_id
  returning * into v_row;

  if not found then
    raise exception 'Operador inexistente' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'user_id', v_row.user_id,
    'display_name', v_row.display_name,
    'role', v_row.role,
    'active', v_row.active);
end;
$$;

revoke all on function public.set_staff_role(uuid, text) from public, anon;
grant execute on function public.set_staff_role(uuid, text) to authenticated;
