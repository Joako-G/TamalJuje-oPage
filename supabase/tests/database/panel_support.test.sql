-- Lo que el panel necesita de la base: nombres del personal, guarnición extra y fecha
-- de servicio local. Cubre S4 y S7 de odd/tasks/f2-panel.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.actuar_como(p_user uuid) returns void language plpgsql as $fn$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$fn$;

alter table public.staff_members disable trigger staff_admin_quota;
delete from public.staff_members;
alter table public.staff_members enable trigger staff_admin_quota;

insert into auth.users(id) values
  ('aaaa0001-0000-4000-8000-000000000001'),
  ('dddd0001-0000-4000-8000-000000000001'),
  ('dddd0002-0000-4000-8000-000000000002');
insert into public.staff_members(user_id, display_name, role, active) values
  ('aaaa0001-0000-4000-8000-000000000001', 'Admin',     'ADMIN',   true),
  ('dddd0001-0000-4000-8000-000000000001', 'Pedidos A', 'PEDIDOS', true),
  ('dddd0002-0000-4000-8000-000000000002', 'De baja',   'PEDIDOS', false);

insert into public.dishes(id, name, price, side_selection, max_standard_sides, allows_extra_side) values
  ('11111111-1111-4111-8111-111111111111', 'Picante', 5000, 'REQUIRED', 2, true),
  ('22222222-2222-4222-8222-222222222222', 'Milanesa', 6000, 'REQUIRED', 2, false);
insert into public.sides(id, name, is_available, is_extra) values
  ('33333333-3333-4333-8333-333333333331', 'Arroz test', true, false),
  ('33333333-3333-4333-8333-333333333332', 'Papa test',  true, false),
  ('33333333-3333-4333-8333-333333333333', 'Extra test', true, true),
  ('33333333-3333-4333-8333-333333333334', 'Extra agotado test', false, true);

create function pg_temp.pedir(p_dish uuid, p_extra uuid) returns jsonb language sql as $fn$
  select public.create_staff_order(
    gen_random_uuid(), 'Cliente', 'Prueba', null, false, null,
    jsonb_build_array(jsonb_build_object('dish_id', p_dish, 'quantity', 2,
      'side_ids', jsonb_build_array('33333333-3333-4333-8333-333333333331', '33333333-3333-4333-8333-333333333332'),
      'extra_side_id', p_extra)));
$fn$;

-- Directorio del personal.
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
select is((select count(*)::int from public.staff_directory()), 3,
  'un PEDIDOS ve los nombres de todo el personal, incluida la gente de baja');
select is((select display_name from public.staff_directory() where user_id = 'aaaa0001-0000-4000-8000-000000000001'),
  'Admin', 'el directorio devuelve el nombre para mostrar');
select pg_temp.actuar_como('dddd0002-0000-4000-8000-000000000002');
select throws_ok('select * from public.staff_directory()', '42501', 'Acceso denegado',
  'una persona de baja no lee el directorio');
select ok(not has_function_privilege('anon', 'public.staff_directory()', 'EXECUTE'),
  'anon no puede ejecutar staff_directory');
select ok(has_function_privilege('authenticated', 'public.staff_directory()', 'EXECUTE'),
  'authenticated puede ejecutar staff_directory');

-- Guarnición extra.
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
create temp table pedido on commit drop as
  select pg_temp.pedir('11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333') as r;
select is((select count(*)::int from public.order_item_sides s join public.order_items i on i.id = s.order_item_id
            where i.order_id = (select (r->>'id')::uuid from pedido) and s.kind = 'EXTRA' and s.side_name = 'Extra test'),
  1, 'la guarnición extra queda guardada como EXTRA, además de las dos comunes');
select is((select extra_side_name from public.order_items where order_id = (select (r->>'id')::uuid from pedido)),
  'Extra test', 'el ítem copia el nombre de la guarnición extra');
select is((select (r->>'total')::numeric from pedido), 10000::numeric,
  'la guarnición extra no modifica el precio');
select throws_ok($$select pg_temp.pedir('22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333')$$,
  '22023', 'El plato no admite guarnición extra', 'un plato que no admite extra la rechaza');
select throws_ok($$select pg_temp.pedir('11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333334')$$,
  '22023', 'Guarnición extra no disponible', 'una guarnición extra agotada se rechaza');
select throws_ok($$select pg_temp.pedir('11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333331')$$,
  '22023', 'Guarnición extra no disponible', 'una guarnición común no entra como extra');
select lives_ok($$select pg_temp.pedir('22222222-2222-4222-8222-222222222222', null)$$,
  'un ítem sin guarnición extra se sigue creando');
select throws_ok($$select public.create_web_reservation(gen_random_uuid(), 'Cliente', 'Web', '+5493885551234', true, null,
    '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1,"side_ids":["33333333-3333-4333-8333-333333333331"],"extra_side_id":"33333333-3333-4333-8333-333333333333"}]'::jsonb)$$,
  '22023', 'El plato no admite guarnición extra', 'un pedido web no puede traer guarnición extra');

-- Una guarnición extra tampoco entra como común: saltearía las dos reglas anteriores.
select throws_ok($$select public.create_web_reservation(gen_random_uuid(), 'Cliente', 'Web', '+5493885551234', true, null,
    '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1,"side_ids":["33333333-3333-4333-8333-333333333333"]}]'::jsonb)$$,
  '22023', 'Guarnición no disponible', 'un pedido web no puede traer el extra como guarnición común');
select throws_ok($$select public.create_staff_order(gen_random_uuid(), 'Cliente', 'Prueba', null, false, null,
    '[{"dish_id":"22222222-2222-4222-8222-222222222222","quantity":1,"side_ids":["33333333-3333-4333-8333-333333333333"]}]'::jsonb)$$,
  '22023', 'Guarnición no disponible', 'un plato que no admite extra no lo acepta como guarnición común');
select lives_ok($$select public.create_web_reservation(gen_random_uuid(), 'Cliente', 'Web', '+5493885551234', true, null,
    '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1,"side_ids":["33333333-3333-4333-8333-333333333331"]}]'::jsonb)$$,
  'un pedido web con una guarnición común se sigue creando');

-- Fecha de servicio.
select is((select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d join pg_attribute a
             on a.attrelid = d.adrelid and a.attnum = d.adnum
            where d.adrelid = 'public.orders'::regclass and a.attname = 'service_date'),
  '((now() AT TIME ZONE ''America/Argentina/Jujuy''::text))::date',
  'service_date usa la fecha de Jujuy y no la de UTC');

select * from finish();
rollback;
