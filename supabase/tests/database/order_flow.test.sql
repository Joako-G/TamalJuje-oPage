-- Flujo de preparación del pedido: asignación atómica, liberación, reasignación,
-- entrega condicionada al pago y método de cobro.
-- Cubre S5 a S13 de odd/tasks/f1-roles-y-flujo-de-pedido.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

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
  ('dddd0002-0000-4000-8000-000000000002', 'Pedidos B', 'PEDIDOS', true);

-- Un plato sin guarniciones, para que los ítems de prueba sean mínimos.
insert into public.dishes(id, name, price, enabled, menu_day, side_selection, max_standard_sides)
values ('11111111-1111-4111-8111-111111111111', 'Tamal', 5000, true, true, 'NONE', 0);

-- Crea un pedido de mostrador actuando como p_actor y devuelve su id.
create function pg_temp.nuevo_pedido(p_actor uuid, p_paid boolean default false,
                                     p_metodo text default null)
returns uuid language plpgsql as $fn$
declare v jsonb;
begin
  perform pg_temp.actuar_como(p_actor);
  v := public.create_staff_order(
    gen_random_uuid(), 'Cliente', 'Prueba', null, false, null,
    '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1}]'::jsonb,
    p_paid, 'MOSTRADOR', p_metodo);
  return (v->>'id')::uuid;
end;
$fn$;

-- Pedido llevado hasta LISTO por p_actor.
create function pg_temp.pedido_listo(p_actor uuid, p_paid boolean default false,
                                     p_metodo text default null)
returns uuid language plpgsql as $fn$
declare v_id uuid;
begin
  v_id := pg_temp.nuevo_pedido(p_actor, p_paid, p_metodo);
  perform pg_temp.actuar_como(p_actor);
  perform public.claim_order(v_id);
  perform public.transition_order_status(v_id, 'LISTO');
  return v_id;
end;
$fn$;

-- ---------------------------------------------------------------- S5 y S6
select has_column('public', 'orders', 'prepared_by', 'orders registra quién prepara');
select has_column('public', 'orders', 'prepared_at', 'orders registra cuándo lo tomó');
select has_column('public', 'orders', 'payment_method', 'orders registra el método de pago');
select has_column('public', 'orders', 'order_channel', 'orders registra el canal del pedido');
select col_default_is('public', 'orders', 'order_channel', 'MOSTRADOR',
  'el canal por defecto es MOSTRADOR');

create temp table semilla as select pg_temp.nuevo_pedido('dddd0001-0000-4000-8000-000000000001') as id;
select throws_ok(
  format($$update public.orders set order_channel = 'TELEPATIA' where id = %L$$,
    (select id from semilla)),
  '23514', null, 'la base rechaza un canal fuera de los tres definidos');
select throws_ok(
  format($$update public.orders set payment_method = 'TRUEQUE' where id = %L$$,
    (select id from semilla)),
  '23514', null, 'la base rechaza un método de pago inexistente');

-- ---------------------------------------------------------------- S7
select col_default_is('public', 'orders', 'status', 'CONFIRMADO',
  'un pedido nace CONFIRMADO, ya no EN_PREPARACION');
select is((select status from public.orders o join semilla s on s.id = o.id),
  'CONFIRMADO', 'create_staff_order deja el pedido CONFIRMADO');
select is((select prepared_by from public.orders o join semilla s on s.id = o.id),
  null, 'el pedido nace sin nadie asignado');

create temp table reserva_web as
  select ((public.create_web_reservation(gen_random_uuid(), 'Cliente', 'Web', '+5493884000000',
    true, null, '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1}]'::jsonb
  ))->>'id')::uuid as id;
select is(
  (select o.status || '/' || o.order_channel from public.orders o join reserva_web w on w.id = o.id),
  'PENDIENTE_CONFIRMACION/WEB', 'la reserva web nace pendiente y con canal WEB');

-- ---------------------------------------------------------------- S8 y S10
create temp table tomado as select pg_temp.nuevo_pedido('dddd0001-0000-4000-8000-000000000001') as id;
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
select public.claim_order(id) from tomado;
select is(
  (select o.status || '/' || o.prepared_by::text from public.orders o join tomado t on t.id = o.id),
  'EN_PREPARACION/dddd0001-0000-4000-8000-000000000001',
  'quien toma el pedido queda en prepared_by');
select isnt(
  (select prepared_at from public.orders o join tomado t on t.id = o.id), null,
  'tomar el pedido deja registrado el momento');

select pg_temp.actuar_como('dddd0002-0000-4000-8000-000000000002');
select throws_ok(
  format($$select public.claim_order(%L)$$, (select id from tomado)),
  '55006', null, 'la segunda persona que toca "Yo lo preparo" recibe un error claro');

create temp table sin_responsable as
  select pg_temp.nuevo_pedido('dddd0001-0000-4000-8000-000000000001') as id;
select throws_ok(
  format($$update public.orders set status = 'EN_PREPARACION', prepared_by = null where id = %L$$,
    (select id from sin_responsable)),
  '23514', null, 'ni una escritura directa deja EN_PREPARACION sin responsable');

create temp table por_transicion as
  select pg_temp.nuevo_pedido('dddd0002-0000-4000-8000-000000000002') as id;
select pg_temp.actuar_como('dddd0002-0000-4000-8000-000000000002');
select public.transition_order_status(id, 'EN_PREPARACION') from por_transicion;
select is(
  (select o.prepared_by::text from public.orders o join por_transicion p on p.id = o.id),
  'dddd0002-0000-4000-8000-000000000002',
  'la transición directa a EN_PREPARACION también asigna responsable');

-- ---------------------------------------------------------------- S9
select pg_temp.actuar_como('dddd0002-0000-4000-8000-000000000002');
select throws_ok(
  format($$select public.release_order(%L)$$, (select id from tomado)),
  '42501', null, 'un tercero no puede liberar un pedido ajeno');

select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
select lives_ok(
  format($$select public.release_order(%L)$$, (select id from tomado)),
  'quien tomó el pedido puede liberarlo');
select is(
  (select o.status || '/' || coalesce(o.prepared_by::text, 'nadie')
     from public.orders o join tomado t on t.id = o.id),
  'CONFIRMADO/nadie', 'liberar devuelve el pedido a CONFIRMADO y sin responsable');

select pg_temp.actuar_como('aaaa0001-0000-4000-8000-000000000001');
select lives_ok(
  format($$select public.assign_order(%L, 'dddd0002-0000-4000-8000-000000000002')$$,
    (select id from tomado)),
  'un ADMIN puede reasignar el pedido a otra persona');

select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
select throws_ok(
  format($$select public.assign_order(%L, 'dddd0001-0000-4000-8000-000000000001')$$,
    (select id from tomado)),
  '42501', null, 'PEDIDOS no puede reasignar');

-- ---------------------------------------------------------------- S11
create temp table listo_impago as
  select pg_temp.pedido_listo('dddd0001-0000-4000-8000-000000000001') as id;
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
select throws_ok(
  format($$select public.transition_order_status(%L, 'ENTREGADO')$$, (select id from listo_impago)),
  '42501', null, 'PEDIDOS no entrega un pedido sin el pago confirmado');

select pg_temp.actuar_como('aaaa0001-0000-4000-8000-000000000001');
select lives_ok(
  format($$select public.transition_order_status(%L, 'ENTREGADO')$$, (select id from listo_impago)),
  'un ADMIN sí puede entregar sin pago confirmado');

create temp table listo_pago as
  select pg_temp.pedido_listo('dddd0001-0000-4000-8000-000000000001', true, 'EFECTIVO') as id;
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
select lives_ok(
  format($$select public.transition_order_status(%L, 'ENTREGADO')$$, (select id from listo_pago)),
  'con el pago confirmado, PEDIDOS entrega sin intervención de nadie');

-- ---------------------------------------------------------------- S12
select throws_ok(
  format($$select public.transition_order_status(%L, 'CANCELADO')$$, (select id from listo_pago)),
  '42501', null, 'PEDIDOS no puede anular un pedido ya entregado');
select pg_temp.actuar_como('aaaa0001-0000-4000-8000-000000000001');
select lives_ok(
  format($$select public.transition_order_status(%L, 'CANCELADO')$$, (select id from listo_pago)),
  'un ADMIN puede anular un pedido ya entregado');

-- ---------------------------------------------------------------- S13
create temp table para_cobrar as
  select pg_temp.nuevo_pedido('dddd0001-0000-4000-8000-000000000001') as id;
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
select throws_ok(
  format($$select public.set_manual_payment_status(%L, 'PAGADO')$$, (select id from para_cobrar)),
  '22023', null, 'no se puede dejar un pedido PAGADO sin método de pago');
select throws_ok(
  format($$select public.set_manual_payment_status(%L, 'PAGADO', 'TRUEQUE')$$,
    (select id from para_cobrar)),
  '22023', null, 'set_manual_payment_status rechaza un método inexistente');
select public.set_manual_payment_status((select id from para_cobrar), 'PAGADO', 'TRANSFERENCIA');
select is(
  (select o.payment_status || '/' || o.payment_method
     from public.orders o join para_cobrar c on c.id = o.id),
  'PAGADO/TRANSFERENCIA', 'el cobro guarda el método elegido');

-- La respuesta de las RPC tiene que alcanzar para pintar la tarjeta del pedido, sin
-- una consulta extra después de cada acción.
create temp table respuesta as
  select pg_temp.nuevo_pedido('dddd0001-0000-4000-8000-000000000001', true, 'MERCADOPAGO') as id;
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
create temp table respuesta_claim as
  select public.claim_order((select id from respuesta)) as r;
select is(
  (select r->>'prepared_by' from respuesta_claim),
  'dddd0001-0000-4000-8000-000000000001',
  'la respuesta de claim_order dice quién quedó a cargo');
select is(
  (select (r->>'order_channel') || '/' || (r->>'payment_method') from respuesta_claim),
  'MOSTRADOR/MERCADOPAGO',
  'la respuesta de las RPC trae el canal y el método de pago');

-- Comportamiento previo que esta migración reescribió y no debe cambiar: la
-- idempotencia de create_order ante un doble toque.
create temp table clave as select gen_random_uuid() as k;
select pg_temp.actuar_como('dddd0001-0000-4000-8000-000000000001');
create temp table primer_intento as
  select ((public.create_staff_order((select k from clave), 'Cliente', 'Idempotente', null,
    false, null, '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1}]'::jsonb
  ))->>'id')::uuid as id;
select is(
  ((public.create_staff_order((select k from clave), 'Cliente', 'Idempotente', null,
    false, null, '[{"dish_id":"11111111-1111-4111-8111-111111111111","quantity":1}]'::jsonb
  ))->>'id')::uuid,
  (select id from primer_intento),
  'la misma clave de idempotencia sigue devolviendo el mismo pedido');

select * from finish();
rollback;
