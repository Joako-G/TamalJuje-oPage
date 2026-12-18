begin;
create extension if not exists pgtap with schema extensions;
select plan(19);
select has_table('public', 'staff_members', 'staff_members existe');
select has_table('public', 'order_item_sides', 'guarniciones normalizadas existen');
select has_table('public', 'order_status_history', 'historial existe');
select has_table('public', 'order_payment_history', 'historial de cobros existe');
select has_column('public', 'orders', 'idempotency_key', 'pedidos tienen idempotencia');
select has_column('public', 'orders', 'customer_phone_e164', 'pedidos tienen teléfono normalizado');
select has_column('public', 'orders', 'sale_completed_by', 'registra quién cerró la venta');
select has_column('public', 'orders', 'payment_updated_by', 'registra quién modificó el pago');
select has_column('public', 'orders', 'last_status_changed_by', 'registra último operador de estado');
select has_column('public', 'order_items', 'unit_price', 'items guardan precio oficial');
select has_index('public', 'orders', 'orders_idempotency_uidx', 'idempotencia tiene índice único');
select has_function('public', 'create_web_reservation', array['uuid','text','text','text','boolean','text','jsonb'], 'RPC web existe');
select has_function('public', 'create_staff_order', array['uuid','text','text','text','boolean','text','jsonb','boolean','text','text'], 'RPC staff existe');
select has_function('public', 'transition_order_status', array['uuid','text'], 'RPC de estados existe');
select ok((select relrowsecurity from pg_class where oid='public.orders'::regclass), 'RLS activo en pedidos');
select results_eq($$select count(*)::bigint from pg_policies where schemaname='public' and tablename='order_items' and 'anon'=any(roles)$$, array[0::bigint], 'anon no tiene política sobre items');
select results_eq($$select count(*)::bigint from pg_policies where schemaname='public' and tablename='order_payment_history' and 'anon'=any(roles)$$, array[0::bigint], 'anon no accede al historial de cobros');
-- Los mensajes de error de las RPC viajan al cliente. Una migracion escrita con la
-- codificacion equivocada los convierte en texto ilegible sin romper ninguna otra
-- asercion, porque nada mas mira el texto. Estas dos lo fijan.
select is(
  (select count(*)::int from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prosrc ~ '[ÃÂ]'),
  0,
  'ninguna funcion tiene texto con doble codificacion UTF-8');
select ok(
  (select p.prosrc like '%Nombre inválido%' from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'create_order'),
  'los mensajes de validación conservan sus acentos');
select * from finish();
rollback;
