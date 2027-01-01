-- Los pedidos solo cambian por las RPC, que validan el rol, el pago y quién lo prepara, y
-- dejan registro. Con el token de una sesión no se puede escribir en las tablas.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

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
  ('dddd0002-0000-4000-8000-000000000002'),
  ('cccc0001-0000-4000-8000-000000000001');
insert into public.staff_members(user_id, display_name, role, active) values
  ('aaaa0001-0000-4000-8000-000000000001', 'Admin',   'ADMIN',   true),
  ('dddd0001-0000-4000-8000-000000000001', 'Pedidos', 'PEDIDOS', true),
  ('dddd0002-0000-4000-8000-000000000002', 'De baja', 'PEDIDOS', false),
  ('cccc0001-0000-4000-8000-000000000001', 'Catálogo', 'CATALOGO', true);
insert into public.dishes(id, name, price, side_selection, max_standard_sides) values
  ('11111111-1111-4111-8111-111111111111', 'Picante', 5000, 'REQUIRED', 2);
insert into public.sides(id, name, is_available) values
  ('33333333-3333-4333-8333-333333333331', 'Arroz test', true);

select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
create temp table pedido on commit drop as
  select (public.create_staff_order('44444444-4444-4444-8444-444444444444', 'Cliente', 'Prueba', null, false, null,
    '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1,"side_ids":["33333333-3333-4333-8333-333333333331"]}]'::jsonb)
    ->>'id')::uuid as id;
grant select on pedido to authenticated;

-- Ni anónimos ni personal tienen privilegios de escritura en las tablas de pedidos.
select ok(not has_table_privilege(r, 'public.' || t, 'INSERT, UPDATE, DELETE, TRUNCATE'),
  format('%s no escribe en %s', r, t))
from unnest(array['anon', 'authenticated']) r
cross join unnest(array['orders', 'order_items', 'order_item_sides', 'order_status_history', 'order_payment_history']) t;

-- Tampoco queda una política que lo permita, por si el privilegio se vuelve a otorgar.
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = t and cmd <> 'SELECT'),
  0, format('%s solo tiene políticas de lectura', t))
from unnest(array['orders', 'order_items', 'order_item_sides', 'order_status_history', 'order_payment_history']) t;

-- Lo que un PEDIDOS podía hacer con su token.
set local role authenticated;
select throws_ok(format('update public.orders set status = %L where id = %L', 'ENTREGADO', id), '42501', null,
  'PEDIDOS no entrega un pedido sin pago salteando la RPC') from pedido;
select throws_ok(format('update public.orders set payment_status = %L where id = %L', 'PAGADO', id), '42501', null,
  'PEDIDOS no marca un pago salteando la RPC') from pedido;
select throws_ok(format('delete from public.orders where id = %L', id), '42501', null,
  'PEDIDOS no borra un pedido') from pedido;
select throws_ok($$insert into public.orders(customer_name, customer_lastname, total) values ('A', 'B', 1)$$, '42501', null,
  'PEDIDOS no inserta un pedido directo');
select throws_ok(format('update public.order_items set quantity = 9 where order_id = %L', id), '42501', null,
  'PEDIDOS no cambia los ítems') from pedido;
select throws_ok(format('delete from public.order_items where order_id = %L', id), '42501', null,
  'PEDIDOS no borra ítems') from pedido;
select throws_ok('delete from public.order_item_sides', '42501', null, 'PEDIDOS no borra guarniciones de un pedido');
select throws_ok('delete from public.order_status_history', '42501', null, 'PEDIDOS no borra el historial');

-- Sigue leyendo todo lo que muestra la tarjeta.
select is((select count(*)::int from public.orders), 1, 'PEDIDOS lee los pedidos');
select is((select count(*)::int from public.order_items), 1, 'PEDIDOS lee los ítems');
select is((select count(*)::int from public.order_item_sides), 1, 'PEDIDOS lee las guarniciones');

-- Y sigue trabajando por las RPC.
select lives_ok(format('select public.claim_order(%L)', id), 'PEDIDOS toma un pedido por la RPC') from pedido;
select lives_ok(format('select public.transition_order_status(%L, %L)', id, 'LISTO'), 'PEDIDOS lo marca listo') from pedido;
select throws_ok(format('select public.transition_order_status(%L, %L)', id, 'ENTREGADO'), null, null,
  'PEDIDOS no lo entrega sin pago') from pedido;
select lives_ok(format('select public.set_manual_payment_status(%L, %L, %L)', id, 'PAGADO', 'EFECTIVO'),
  'PEDIDOS registra el cobro') from pedido;
select lives_ok(format('select public.set_manual_payment_status(%L, %L)', id, 'PENDIENTE'),
  'PEDIDOS deshace un cobro antes de entregar') from pedido;
select lives_ok(format('select public.set_manual_payment_status(%L, %L, %L)', id, 'PAGADO', 'EFECTIVO'),
  'PEDIDOS lo vuelve a cobrar') from pedido;
select lives_ok(format('select public.transition_order_status(%L, %L)', id, 'ENTREGADO'), 'PEDIDOS lo entrega pagado') from pedido;
select is((select status from public.orders), 'ENTREGADO', 'el pedido queda entregado');

-- Con el pedido entregado, sacar o anular el pago es de ADMIN.
select throws_ok(format('select public.set_manual_payment_status(%L, %L)', id, 'PENDIENTE'), '42501',
  'Solo un ADMIN puede revertir el pago de un pedido ya entregado', 'PEDIDOS no revierte el pago de un pedido entregado') from pedido;
select throws_ok(format('select public.set_manual_payment_status(%L, %L)', id, 'ANULADO'), '42501',
  'Solo un ADMIN puede revertir el pago de un pedido ya entregado', 'PEDIDOS no anula el pago de un pedido entregado') from pedido;
reset role;

select pg_temp.actuar_como('cccc0001-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok(format('select public.set_manual_payment_status(%L, %L)', id, 'PENDIENTE'), '42501',
  'Solo un ADMIN puede revertir el pago de un pedido ya entregado', 'CATALOGO tampoco lo revierte') from pedido;
select is((select payment_status || ' ' || payment_method from public.orders), 'PAGADO EFECTIVO', 'el pago queda como estaba');
reset role;

-- ADMIN tampoco: sus acciones también tienen que quedar registradas.
select pg_temp.actuar_como('aaaa0001-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok(format('update public.orders set total = 1 where id = %L', id), '42501', null,
  'ADMIN no escribe directo en pedidos') from pedido;
select throws_ok(format('delete from public.orders where id = %L', id), '42501', null,
  'ADMIN no borra pedidos') from pedido;
select is((select count(*)::int from public.orders), 1, 'ADMIN lee los pedidos');
select lives_ok(format('select public.set_manual_payment_status(%L, %L)', id, 'PENDIENTE'),
  'ADMIN revierte el pago de un pedido entregado') from pedido;
select is((select payment_status from public.orders), 'PENDIENTE', 'el pago queda pendiente');
reset role;

-- Un pedido que ADMIN dejó entregado sin pago lo puede cobrar cualquiera del personal.
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok(format('select public.set_manual_payment_status(%L, %L, %L)', id, 'PAGADO', 'TRANSFERENCIA'),
  'PEDIDOS cobra un pedido ya entregado') from pedido;
select is((select payment_status || ' ' || payment_method from public.orders), 'PAGADO TRANSFERENCIA', 'el cobro queda registrado');
reset role;

select pg_temp.actuar_como('dddd0002-0000-4000-8000-000000000002');
set local role authenticated;
select is((select count(*)::int from public.orders), 0, 'una persona de baja no lee pedidos');
reset role;

-- El catálogo no cambia: sigue con sus propias políticas.
select ok(has_table_privilege('authenticated', 'public.dishes', 'UPDATE') and has_table_privilege('authenticated', 'public.sides', 'UPDATE'),
  'el catálogo se sigue editando con sus políticas');

select * from finish();
rollback;
