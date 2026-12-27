-- Roles del personal: jerarquía acumulativa, cuota de ADMIN y permisos en la base.
-- Cubre S1, S2, S3 y S4 de odd/tasks/f1-roles-y-flujo-de-pedido.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- Impersona a un usuario. Setea las tres variantes de claim porque auth.uid() lee
-- 'request.jwt.claim.sub' en algunas versiones y 'request.jwt.claims' en otras.
create function pg_temp.actuar_como(p_user uuid) returns void language plpgsql as $fn$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$fn$;

-- Punto de partida determinista: el test no depende del personal que ya exista en el
-- entorno donde corre. El trigger se desactiva solo para poder vaciar la tabla, y todo
-- queda revertido por el rollback del final.
alter table public.staff_members disable trigger staff_admin_quota;
delete from public.staff_members;
alter table public.staff_members enable trigger staff_admin_quota;

insert into auth.users(id) values
  ('aaaa0001-0000-4000-8000-000000000001'),
  ('aaaa0002-0000-4000-8000-000000000002'),
  ('aaaa0003-0000-4000-8000-000000000003'),
  ('cccc0001-0000-4000-8000-000000000001'),
  ('dddd0001-0000-4000-8000-000000000001'),
  ('eeee0001-0000-4000-8000-000000000001'),
  ('ffff0001-0000-4000-8000-000000000001'),
  ('ffff0002-0000-4000-8000-000000000002');

insert into public.staff_members(user_id, display_name, role, active) values
  ('aaaa0001-0000-4000-8000-000000000001', 'Admin Uno',   'ADMIN',    true),
  ('aaaa0002-0000-4000-8000-000000000002', 'Admin Dos',   'ADMIN',    true),
  ('aaaa0003-0000-4000-8000-000000000003', 'Admin Tres',  'ADMIN',    true),
  ('cccc0001-0000-4000-8000-000000000001', 'Catalogo',    'CATALOGO', true),
  ('dddd0001-0000-4000-8000-000000000001', 'Pedidos',     'PEDIDOS',  true),
  ('eeee0001-0000-4000-8000-000000000001', 'Reasignable', 'PEDIDOS',  true),
  ('ffff0001-0000-4000-8000-000000000001', 'Inactivo',    'ADMIN',    false);

insert into public.sides(name) values ('Arroz');
insert into public.dishes(name, price, enabled, menu_day) values ('Picante de pollo', 9000, true, true);

create temp table conteo_personal as select count(*)::int as n from public.staff_members;
grant select on conteo_personal to authenticated;

-- S1: la columna y su contrato.
select has_column('public', 'staff_members', 'role', 'staff_members tiene rol');
select col_not_null('public', 'staff_members', 'role', 'el rol es obligatorio');
select col_default_is('public', 'staff_members', 'role', 'PEDIDOS', 'el rol por defecto es PEDIDOS');
select throws_ok(
  $$update public.staff_members set role = 'JEFE'
    where user_id = 'dddd0001-0000-4000-8000-000000000001'$$,
  '23514', null, 'la base rechaza un rol fuera de los tres definidos');

-- S1: jerarquía acumulativa.
select ok(private.has_staff_role('CATALOGO', 'aaaa0001-0000-4000-8000-000000000001'),
  'ADMIN alcanza CATALOGO');
select ok(private.has_staff_role('PEDIDOS', 'aaaa0001-0000-4000-8000-000000000001'),
  'ADMIN alcanza PEDIDOS');
select ok(not private.has_staff_role('ADMIN', 'cccc0001-0000-4000-8000-000000000001'),
  'CATALOGO no alcanza ADMIN');
select ok(not private.has_staff_role('CATALOGO', 'dddd0001-0000-4000-8000-000000000001'),
  'PEDIDOS no alcanza CATALOGO');
select ok(not private.has_staff_role('SUPERJEFE', 'aaaa0001-0000-4000-8000-000000000001'),
  'un rol desconocido falla cerrado, incluso para un ADMIN');
select ok(not private.has_staff_role('PEDIDOS', 'ffff0001-0000-4000-8000-000000000001'),
  'el personal inactivo no alcanza ningún rol');

-- S3: cuota de ADMIN.
select hasnt_trigger('public', 'staff_members', 'staff_active_limit',
  'el límite de tres operadores totales ya no existe');
select throws_ok(
  $$insert into public.staff_members(user_id, display_name, role, active)
    values ('ffff0002-0000-4000-8000-000000000002', 'Admin Cuatro', 'ADMIN', true)$$,
  '23514', null, 'el cuarto ADMIN activo es rechazado');
select lives_ok(
  $$insert into public.staff_members(user_id, display_name, role, active)
    values ('ffff0002-0000-4000-8000-000000000002', 'Pedidos Cuatro', 'PEDIDOS', true)$$,
  'los roles sin cuota no tienen límite de cantidad');

-- S4: RLS activo y políticas por rol.
select results_eq(
  $$select count(*)::bigint from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity$$,
  array[0::bigint],
  'ninguna tabla de public queda sin RLS');
select results_eq(
  $$select count(*)::bigint from pg_policies
    where schemaname = 'public' and tablename in ('dishes','sides','dish_sides') and cmd = 'ALL'$$,
  array[0::bigint],
  'el catálogo no tiene políticas que cubran todos los comandos a la vez');
select results_eq(
  $$select count(*)::bigint from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and coalesce(qual,'') || coalesce(with_check,'') like '%is_active_staff%'$$,
  array[0::bigint],
  'las imágenes del catálogo ya no se escriben con el permiso plano de staff');

select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
set local role authenticated;
select isnt_empty($$select id from public.dishes$$, 'PEDIDOS puede leer el catálogo');
select throws_ok(
  $$insert into public.dishes(name, price) values ('Plato trucho', 1)$$,
  '42501', null, 'PEDIDOS no puede escribir el catálogo');
select throws_ok(
  $$select public.set_staff_role('eeee0001-0000-4000-8000-000000000001', 'ADMIN')$$,
  '42501', null, 'PEDIDOS no puede cambiar roles');
select is((select count(*)::int from public.staff_members), 1,
  'PEDIDOS solo se ve a sí mismo en staff_members');
reset role;

select pg_temp.actuar_como('cccc0001-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok(
  $$insert into public.dishes(name, price) values ('Ñoquis', 8000)$$,
  'CATALOGO puede escribir el catálogo');
select throws_ok(
  $$select public.set_staff_role('eeee0001-0000-4000-8000-000000000001', 'ADMIN')$$,
  '42501', null, 'CATALOGO no puede cambiar roles');
reset role;

select pg_temp.actuar_como('aaaa0001-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok(
  $$select public.set_staff_role('eeee0001-0000-4000-8000-000000000001', 'CATALOGO')$$,
  'ADMIN puede cambiar roles');
select throws_ok(
  $$select public.set_staff_role('eeee0001-0000-4000-8000-000000000001', 'JEFE')$$,
  '22023', null, 'set_staff_role rechaza un rol inexistente');
select throws_ok(
  $$select public.set_staff_role('aaaa0001-0000-4000-8000-000000000001', 'PEDIDOS')$$,
  '42501', null, 'un ADMIN no puede quitarse el rol a sí mismo');
select is((select count(*)::int from public.staff_members), (select n from conteo_personal) + 1,
  'ADMIN ve a todo el personal');
reset role;

-- S3: la base no se queda sin ADMIN.
update public.staff_members set role = 'PEDIDOS'
where user_id in ('aaaa0002-0000-4000-8000-000000000002', 'aaaa0003-0000-4000-8000-000000000003');
select throws_ok(
  $$update public.staff_members set active = false
    where user_id = 'aaaa0001-0000-4000-8000-000000000001'$$,
  '23514', null, 'no se puede desactivar al último ADMIN');

select * from finish();
rollback;
