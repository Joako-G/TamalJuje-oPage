begin;
create extension if not exists pgtap with schema extensions;
select plan(20);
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
-- asercion, porque nada mas mira el texto.
-- La clase de caracteres se arma con chr() a proposito. Escrita literal, este
-- archivo quedaria expuesto al mismo defecto que vigila: si se reescribe con la
-- codificacion equivocada, los dos caracteres cambian y el aserto pasa igual.
select is(
  (select count(*)::int from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prosrc ~ ('[' || chr(195) || chr(194) || ']')),
  0,
  'ningun cuerpo de funcion de public o private tiene doble codificacion UTF-8');
select ok(
  (select bool_and(p.prosrc like '%Nombre inválido%') from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'create_order'),
  'los mensajes de validación de create_order conservan sus acentos');
-- El volcado de pg_dump revoca FROM PUBLIC pero no contra anon, que en Supabase
-- recibe execute por default privileges. Este aserto cubre toda RPC presente y
-- futura, no solo las tres que se encontraron perdidas.
select is(
  (select count(*)::int from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and has_function_privilege('anon', p.oid, 'EXECUTE')),
  0,
  'anon no puede ejecutar ninguna funcion security definer de public');
select * from finish();
rollback;
