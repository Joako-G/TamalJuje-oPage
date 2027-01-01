-- El historial de pagos guarda también el método, y con el pedido entregado y pagado solo un
-- ADMIN lo cambia. La caja suma por método, así que un cambio sin registro altera el cierre.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

create function pg_temp.actuar_como(p_user uuid) returns void language plpgsql as $fn$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$fn$;

-- Última fila del historial: estado, método y quién lo hizo.
create function pg_temp.ultimo() returns text language sql as $fn$
  select format('%s>%s %s>%s %s',
    coalesce(h->>'from_status', '-'), h->>'to_status',
    coalesce(h->>'from_method', '-'), coalesce(h->>'to_method', '-'),
    (select display_name from public.staff_members where user_id = (h->>'changed_by')::uuid))
  from (select to_jsonb(p) as h from public.order_payment_history p order by p.id desc limit 1) ultima;
$fn$;
create function pg_temp.filas() returns integer language sql as $fn$
  select count(*)::int from public.order_payment_history;
$fn$;

alter table public.staff_members disable trigger staff_admin_quota;
delete from public.staff_members;
alter table public.staff_members enable trigger staff_admin_quota;

insert into auth.users(id) values
  ('aaaa0001-0000-4000-8000-000000000001'),
  ('cccc0001-0000-4000-8000-000000000001'),
  ('dddd0001-0000-4000-8000-000000000001');
insert into public.staff_members(user_id, display_name, role, active) values
  ('aaaa0001-0000-4000-8000-000000000001', 'Admin',    'ADMIN',    true),
  ('cccc0001-0000-4000-8000-000000000001', 'Catálogo', 'CATALOGO', true),
  ('dddd0001-0000-4000-8000-000000000001', 'Pedidos',  'PEDIDOS',  true);
insert into public.dishes(id, name, price, side_selection, max_standard_sides) values
  ('11111111-1111-4111-8111-111111111111', 'Picante', 5000, 'REQUIRED', 2);
insert into public.sides(id, name, is_available) values
  ('33333333-3333-4333-8333-333333333331', 'Arroz test', true);

select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
create temp table pedido on commit drop as
  select (public.create_staff_order('44444444-4444-4444-8444-444444444444', 'Cliente', 'Prueba', null, false, null,
    '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1,"side_ids":["33333333-3333-4333-8333-333333333331"]}]'::jsonb,
    true, 'MOSTRADOR', 'EFECTIVO')->>'id')::uuid as id;
select is(pg_temp.ultimo(), '->PAGADO ->EFECTIVO Pedidos', 'un pedido creado pago guarda el método');

-- Antes de entregar, cualquiera del personal corrige el método, y queda registrado.
select lives_ok(format('select public.set_manual_payment_status(%L, %L, %L)', id, 'PAGADO', 'TRANSFERENCIA'),
  'PEDIDOS corrige el método antes de entregar') from pedido;
select is(pg_temp.ultimo(), 'PAGADO>PAGADO EFECTIVO>TRANSFERENCIA Pedidos', 'el cambio de método queda en el historial');
select is(pg_temp.filas(), 2, 'con una sola fila');
select public.set_manual_payment_status(id, 'PAGADO', 'TRANSFERENCIA') from pedido;
select is(pg_temp.filas(), 2, 'repetir el mismo pago no agrega filas');

select public.set_manual_payment_status(id, 'PENDIENTE') from pedido;
select is(pg_temp.ultimo(), 'PAGADO>PENDIENTE TRANSFERENCIA>TRANSFERENCIA Pedidos', 'deshacer el cobro queda registrado');
select public.set_manual_payment_status(id, 'PAGADO', 'EFECTIVO') from pedido;
select is(pg_temp.ultimo(), 'PENDIENTE>PAGADO TRANSFERENCIA>EFECTIVO Pedidos', 'cobrar de nuevo con otro método también');

select public.claim_order(id) from pedido;
select public.transition_order_status(id, 'LISTO') from pedido;
select public.transition_order_status(id, 'ENTREGADO') from pedido;
select is(pg_temp.filas(), 4, 'los cambios de estado del pedido no agregan filas de pago');

-- Entregado y pagado: el método es de ADMIN.
select throws_ok(format('select public.set_manual_payment_status(%L, %L, %L)', id, 'PAGADO', 'TRANSFERENCIA'), '42501',
  'Solo un ADMIN puede cambiar el método de pago de un pedido ya entregado', 'PEDIDOS no cambia el método de un pedido entregado') from pedido;
select lives_ok(format('select public.set_manual_payment_status(%L, %L, %L)', id, 'PAGADO', 'EFECTIVO'),
  'repetir el mismo método no es un cambio') from pedido;
select lives_ok(format('select public.set_manual_payment_status(%L, %L)', id, 'PAGADO'),
  'repetir el pago sin método tampoco') from pedido;
select pg_temp.actuar_como('cccc0001-0000-4000-8000-000000000001');
select throws_ok(format('select public.set_manual_payment_status(%L, %L, %L)', id, 'PAGADO', 'TRANSFERENCIA'), '42501',
  'Solo un ADMIN puede cambiar el método de pago de un pedido ya entregado', 'CATALOGO tampoco') from pedido;
select is((select payment_method from public.orders), 'EFECTIVO', 'el método queda como estaba');
select is(pg_temp.filas(), 4, 'y el historial también');

-- ADMIN puede, y queda a su nombre.
select pg_temp.actuar_como('aaaa0001-0000-4000-8000-000000000001');
select lives_ok(format('select public.set_manual_payment_status(%L, %L, %L)', id, 'PAGADO', 'TRANSFERENCIA'),
  'ADMIN cambia el método de un pedido entregado') from pedido;
select is(pg_temp.ultimo(), 'PAGADO>PAGADO EFECTIVO>TRANSFERENCIA Admin', 'el cambio queda a nombre del ADMIN');
select is((select payment_updated_by from public.orders), 'aaaa0001-0000-4000-8000-000000000001'::uuid,
  'el pedido muestra quién hizo el último cambio de pago');
select lives_ok(format('select public.set_manual_payment_status(%L, %L)', id, 'PENDIENTE'),
  'ADMIN revierte el pago de un pedido entregado') from pedido;
select is(pg_temp.ultimo(), 'PAGADO>PENDIENTE TRANSFERENCIA>TRANSFERENCIA Admin', 'la reversión queda a nombre del ADMIN');

-- Uno entregado y sin pagar lo cobra cualquiera, con el método que corresponda.
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
select lives_ok(format('select public.set_manual_payment_status(%L, %L, %L)', id, 'PAGADO', 'EFECTIVO'),
  'PEDIDOS cobra un pedido entregado sin pagar') from pedido;
select is(pg_temp.ultimo(), 'PENDIENTE>PAGADO TRANSFERENCIA>EFECTIVO Pedidos', 'y queda registrado');

-- Si el pedido pagado se cancela, cualquiera del personal registra la devolución.
select pg_temp.actuar_como('aaaa0001-0000-4000-8000-000000000001');
select public.transition_order_status(id, 'CANCELADO') from pedido;
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
select lives_ok(format('select public.set_manual_payment_status(%L, %L)', id, 'ANULADO'),
  'PEDIDOS registra la devolución de un pedido cancelado') from pedido;
select is(pg_temp.ultimo(), 'PAGADO>ANULADO EFECTIVO>EFECTIVO Pedidos', 'la devolución queda a su nombre');

select * from finish();
rollback;
