-- Editar un pedido: solo antes de LISTO y sin pagar, con los precios y el total a cargo de
-- la base. Lo que ya estaba pedido conserva su precio; lo nuevo toma el del catálogo.
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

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
  ('aaaa0001-0000-4000-8000-000000000001', 'Admin',   'ADMIN',   true),
  ('dddd0001-0000-4000-8000-000000000001', 'Pedidos', 'PEDIDOS', true),
  ('dddd0002-0000-4000-8000-000000000002', 'De baja', 'PEDIDOS', false);

insert into public.dishes(id, name, price, side_selection, max_standard_sides, allows_extra_side) values
  ('11111111-1111-4111-8111-111111111111', 'Picante', 5000, 'REQUIRED', 2, true),
  ('22222222-2222-4222-8222-222222222222', 'Tamal',   2000, 'NONE',     0, false);
insert into public.sides(id, name, is_available, is_extra) values
  ('33333333-3333-4333-8333-333333333331', 'Arroz test', true, false),
  ('33333333-3333-4333-8333-333333333333', 'Extra test', true, true);

-- Un picante (con arroz y extra) y dos tamales: 9000.
create function pg_temp.crear(p_paid boolean default false) returns uuid language sql as $fn$
  select (public.create_staff_order(gen_random_uuid(), 'Cliente', 'Prueba', null, false, null,
    '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1,"side_ids":["33333333-3333-4333-8333-333333333331"],"extra_side_id":"33333333-3333-4333-8333-333333333333"},
      {"dish_id":"22222222-2222-4222-8222-222222222222","quantity":2}]'::jsonb,
    p_paid, 'MOSTRADOR', case when p_paid then 'EFECTIVO' end)->>'id')::uuid;
$fn$;
create function pg_temp.item(p_order uuid, p_dish text) returns uuid language sql as $fn$
  select id from public.order_items where order_id = p_order and dish_name = p_dish limit 1;
$fn$;
create function pg_temp.queda(p_order uuid, p_dish text, p_qty integer) returns jsonb language sql as $fn$
  select jsonb_build_object('id', pg_temp.item(p_order, p_dish), 'quantity', p_qty);
$fn$;
create function pg_temp.igual(p_order uuid) returns jsonb language sql as $fn$
  select jsonb_agg(jsonb_build_object('id', id, 'quantity', quantity)) from public.order_items where order_id = p_order;
$fn$;
create function pg_temp.editar(p_order uuid, p_items jsonb, p_revision integer default null, p_notes text default null,
  p_name text default 'Cliente', p_phone text default null) returns jsonb language sql as $fn$
  select public.update_order(p_order,
    coalesce(p_revision, (select revision from public.orders where id = p_order)),
    p_name, 'Prueba', p_phone, p_notes, p_items);
$fn$;
create function pg_temp.total(p_order uuid) returns numeric language sql as $fn$
  select total from public.orders where id = p_order;
$fn$;
create function pg_temp.historial(p_order uuid) returns integer language sql as $fn$
  select count(*)::int from public.order_edit_history where order_id = p_order;
$fn$;

create temp table t(k text primary key, id uuid) on commit drop;
create function pg_temp.p(p_k text) returns uuid language sql as $fn$ select id from t where k = p_k; $fn$;

select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
insert into t values ('a', pg_temp.crear());
select is(pg_temp.total(pg_temp.p('a')), 9000::numeric, 'el pedido de partida suma 9000');
select is((select revision from public.orders where id = pg_temp.p('a')), 0, 'un pedido nace sin ediciones');

-- Cantidades y precios.
update public.dishes set price = 3000 where name = 'Tamal';
select pg_temp.editar(pg_temp.p('a'), jsonb_build_array(
  pg_temp.queda(pg_temp.p('a'), 'Picante', 1), pg_temp.queda(pg_temp.p('a'), 'Tamal', 3)));
select is(pg_temp.total(pg_temp.p('a')), 11000::numeric, 'lo ya pedido conserva su precio aunque cambie el catálogo');
select is((select revision from public.orders where id = pg_temp.p('a')), 1, 'la edición sube la revisión');
select is((select extra_side_name from public.order_items where id = pg_temp.item(pg_temp.p('a'), 'Picante')),
  'Extra test', 'el ítem que queda conserva la guarnición extra');
select is((select count(*)::int from public.order_item_sides where order_item_id = pg_temp.item(pg_temp.p('a'), 'Picante')),
  2, 'y todas sus guarniciones');

select pg_temp.editar(pg_temp.p('a'), jsonb_build_array(
  pg_temp.queda(pg_temp.p('a'), 'Picante', 1),
  '{"dish_id":"22222222-2222-4222-8222-222222222222","quantity":1,"price":1,"unit_price":1}'::jsonb));
select is(pg_temp.total(pg_temp.p('a')), 8000::numeric, 'quita lo que falta y cobra lo nuevo al precio del catálogo, no al enviado');
select is((select count(*)::int from public.order_items where order_id = pg_temp.p('a')), 2, 'no quedan ítems viejos');

-- Historial.
select is((select jsonb_build_array(before->'total', after->'total', jsonb_array_length(before->'items'))
  from public.order_edit_history where order_id = pg_temp.p('a') order by id desc limit 1),
  '[11000.00, 8000.00, 2]'::jsonb, 'el historial guarda cómo estaba y cómo quedó');
select is((select changed_by from public.order_edit_history where order_id = pg_temp.p('a') order by id desc limit 1),
  'dddd0001-0000-4000-8000-000000000001'::uuid, 'y quién lo hizo');
select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')));
select is(pg_temp.historial(pg_temp.p('a')), 2, 'guardar sin cambios no agrega historial');
select is((select revision from public.orders where id = pg_temp.p('a')), 2, 'ni sube la revisión');

-- Datos del cliente.
select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')), null, '  Sin sal ', ' Ana ', '+5493885551234');
select is((select array[customer_name, notes, customer_phone_e164] from public.orders where id = pg_temp.p('a')),
  array['Ana', 'Sin sal', '+5493885551234'], 'cambia nombre, notas y teléfono');
select is(pg_temp.total(pg_temp.p('a')), 8000::numeric, 'sin tocar el total');
select is(pg_temp.historial(pg_temp.p('a')), 3, 'y queda en el historial');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')), null, null, 'A')$$,
  '22023', 'Nombre inválido', 'rechaza un nombre corto');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')), null, null, 'Ana', '123')$$,
  '22023', 'Teléfono inválido', 'rechaza un teléfono mal escrito');

-- Dos personas editando a la vez.
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')), 0)$$,
  '55006', 'El pedido cambió mientras se editaba. Volver a abrirlo.', 'una revisión vieja se rechaza');
select throws_ok($$select public.update_order(pg_temp.p('a'), null, 'Ana', 'Prueba', null, null, pg_temp.igual(pg_temp.p('a')))$$,
  '55006', null, 'sin revisión también');

-- Ítems inválidos.
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), '[]')$$, '22023', 'Pedido vacío o demasiado grande', 'no se puede vaciar');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), null)$$, '22023', 'Pedido vacío o demasiado grande', 'ni mandar nulo');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), jsonb_build_array(pg_temp.queda(pg_temp.p('a'), 'Picante', 0)))$$,
  '22023', 'Cantidad inválida', 'cantidad cero');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), jsonb_build_array(pg_temp.queda(pg_temp.p('a'), 'Picante', 51)))$$,
  '22023', 'Cantidad inválida', 'cantidad mayor a 50');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), jsonb_build_array(pg_temp.queda(pg_temp.p('a'), 'Picante', null)))$$,
  '22023', 'Cantidad inválida', 'sin cantidad');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), jsonb_build_array(
    pg_temp.queda(pg_temp.p('a'), 'Picante', 1), pg_temp.queda(pg_temp.p('a'), 'Picante', 2)))$$,
  '22023', 'Ítems repetidos', 'el mismo ítem dos veces');
insert into t values ('otro', pg_temp.crear());
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('otro')))$$,
  '22023', 'El ítem no pertenece al pedido', 'un ítem de otro pedido');
select is(pg_temp.total(pg_temp.p('otro')), 11000::numeric, 'y el otro pedido no cambia');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1}]')$$,
  '22023', 'Selección de guarniciones inválida', 'un plato nuevo cumple las mismas reglas que al crear');

-- Agotados: se conserva o se reduce lo pedido, pero no se suma.
update public.dishes set enabled = false where name = 'Picante';
select lives_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')), null, 'otra nota')$$,
  'un plato agotado que ya estaba no impide editar');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), jsonb_build_array(pg_temp.queda(pg_temp.p('a'), 'Picante', 2)))$$,
  '22023', 'Plato no disponible', 'no se suman unidades de un plato agotado');
update public.dishes set enabled = true where name = 'Picante';
update public.sides set is_available = false where name = 'Arroz test';
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), jsonb_build_array(pg_temp.queda(pg_temp.p('a'), 'Picante', 2)))$$,
  '22023', 'Guarnición no disponible', 'ni con una guarnición agotada');
update public.sides set is_available = true where name = 'Arroz test';
select pg_temp.editar(pg_temp.p('a'), jsonb_build_array(pg_temp.queda(pg_temp.p('a'), 'Picante', 2)));
select is(pg_temp.total(pg_temp.p('a')), 10000::numeric, 'con todo disponible sí se suman');

-- Estados y pago.
select public.claim_order(pg_temp.p('a'));
select lives_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')), null, 'en cocina')$$, 'se edita en preparación');
select public.set_manual_payment_status(pg_temp.p('a'), 'PAGADO', 'EFECTIVO');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')))$$,
  '22023', 'El pedido ya está cobrado. Corregir el cobro antes de editarlo.', 'cobrado no se edita');
select public.set_manual_payment_status(pg_temp.p('a'), 'ANULADO');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')))$$,
  '22023', 'Solo se puede editar un pedido sin cobrar', 'con el pago anulado tampoco');
select public.set_manual_payment_status(pg_temp.p('a'), 'PENDIENTE');
select lives_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')), null, 'de nuevo')$$, 'al corregir el cobro se edita otra vez');
select public.transition_order_status(pg_temp.p('a'), 'LISTO');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')))$$,
  '22023', 'Solo se puede editar un pedido que todavía no está listo', 'listo no se edita');
select pg_temp.actuar_como('aaaa0001-0000-4000-8000-000000000001');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')))$$,
  '22023', 'Solo se puede editar un pedido que todavía no está listo', 'ni siquiera un ADMIN');
select public.transition_order_status(pg_temp.p('a'), 'CANCELADO');
select throws_ok($$select pg_temp.editar(pg_temp.p('a'), pg_temp.igual(pg_temp.p('a')))$$, '22023', null, 'cancelado tampoco');

-- Pedido web sin confirmar.
insert into t values ('web', (public.create_web_reservation(gen_random_uuid(), 'Cliente', 'Web', '+5493885551234', true, null,
  '[{"dish_id":"22222222-2222-4222-8222-222222222222","quantity":1}]'::jsonb)->>'id')::uuid);
select lives_ok($$select pg_temp.editar(pg_temp.p('web'), pg_temp.igual(pg_temp.p('web')) ||
    '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1,"side_ids":["33333333-3333-4333-8333-333333333331"],"extra_side_id":"33333333-3333-4333-8333-333333333333"}]'::jsonb,
    null, null, 'Cliente', '+5493885551234')$$, 'el personal edita un pedido web y le agrega un extra');
select is((select array[status, source, order_channel] from public.orders where id = pg_temp.p('web')),
  array['PENDIENTE_CONFIRMACION', 'WEB', 'WEB'], 'sigue pendiente y siendo de la web');
select throws_ok($$select pg_temp.editar(pg_temp.p('web'), pg_temp.igual(pg_temp.p('web')))$$,
  '22023', 'Teléfono inválido', 'un pedido web no puede quedar sin teléfono');

-- Permisos.
select throws_ok($$select public.update_order(gen_random_uuid(), 0, 'Ana', 'Paz', null, null, '[]')$$,
  'P0002', 'Pedido inexistente', 'pedido inexistente');
select pg_temp.actuar_como('dddd0002-0000-4000-8000-000000000002');
select throws_ok($$select pg_temp.editar(pg_temp.p('web'), pg_temp.igual(pg_temp.p('web')))$$,
  '42501', 'Acceso denegado', 'una persona de baja no edita');
select ok(not has_function_privilege('anon', 'public.update_order(uuid,integer,text,text,text,text,jsonb)', 'EXECUTE'),
  'anon no puede editar');
select ok(has_function_privilege('authenticated', 'public.update_order(uuid,integer,text,text,text,text,jsonb)', 'EXECUTE'),
  'authenticated sí, y la función valida el rol');
select ok((select relrowsecurity from pg_class where oid = 'public.order_edit_history'::regclass), 'el historial tiene RLS');
select ok(not (has_table_privilege('authenticated', 'public.order_edit_history', 'INSERT, UPDATE, DELETE, TRUNCATE')
  or has_table_privilege('anon', 'public.order_edit_history', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')),
  'nadie lo escribe por la API y anon no lo lee');
select ok(has_table_privilege('authenticated', 'public.order_edit_history', 'SELECT'), 'el personal lo lee');
select ok(not has_function_privilege('authenticated', 'private.add_order_item(uuid,text,jsonb)', 'EXECUTE')
  or not has_schema_privilege('authenticated', 'private', 'USAGE'), 'la función interna no se alcanza desde la API');

-- Cobrar mientras otra persona edita.
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
insert into t values ('cobro', pg_temp.crear());
select is(pg_temp.total(pg_temp.p('cobro')), 11000::numeric, 'en pantalla se ve 11000');
select pg_temp.editar(pg_temp.p('cobro'), jsonb_build_array(pg_temp.queda(pg_temp.p('cobro'), 'Picante', 1)));
select throws_ok($$select public.set_manual_payment_status(pg_temp.p('cobro'), 'PAGADO', 'EFECTIVO', 11000)$$,
  '55006', 'El total del pedido cambió. Revisarlo antes de cobrar.', 'no se cobra un total viejo');
select is((select payment_status from public.orders where id = pg_temp.p('cobro')), 'PENDIENTE', 'y sigue sin pagar');
select lives_ok($$select public.set_manual_payment_status(pg_temp.p('cobro'), 'PAGADO', 'EFECTIVO', 5000)$$, 'con el total actual sí');
select lives_ok($$select public.set_manual_payment_status(pg_temp.p('otro'), 'PAGADO', 'EFECTIVO')$$,
  'sin informar el total se cobra como antes');
select ok(not has_function_privilege('anon', 'public.set_manual_payment_status(uuid,text,text,numeric)', 'EXECUTE'),
  'anon no puede cobrar');
select is((select count(*)::int from pg_proc where proname = 'set_manual_payment_status'), 1, 'queda una sola versión de la función');

select * from finish();
rollback;
