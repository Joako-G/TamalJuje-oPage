-- Lo que se escribe en un formulario es un dato, nunca parte de una consulta. Estos textos
-- entran directo por la API, sin pasar por la validación de la pantalla.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

select is_empty($$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosrc ~* '\mexecute\M'
$$, 'ninguna función arma SQL con texto');
select is_empty($$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef
    and not coalesce(p.proconfig, '{}') @> array['search_path=""']
$$, 'las funciones con permisos elevados fijan el search_path');

alter table public.staff_members disable trigger staff_admin_quota;
delete from public.staff_members;
alter table public.staff_members enable trigger staff_admin_quota;
insert into auth.users(id) values ('aaaa0009-0000-4000-8000-000000000009');
insert into public.staff_members(user_id, display_name, role, active)
  values ('aaaa0009-0000-4000-8000-000000000009', 'Catálogo', 'CATALOGO', true);
insert into public.dishes(id, name, price, side_selection, max_standard_sides)
  values ('99999999-9999-4999-8999-999999999991', 'Tamal iny', 2000, 'NONE', 0);

select set_config('request.jwt.claims',
  '{"sub":"aaaa0009-0000-4000-8000-000000000009","role":"authenticated"}', true),
  set_config('request.jwt.claim.sub', 'aaaa0009-0000-4000-8000-000000000009', true),
  set_config('request.jwt.claim.role', 'authenticated', true);

create temp table ataque(nombre text, apellido text, notas text) on commit drop;
insert into ataque values ('x''; drop table public.orders; --', ''' or ''1''=''1', '$$; update public.orders set total = 0; $$ \'' "" /* */');
create temp table antes on commit drop as select count(*) as pedidos from public.orders;
create temp table creado(id uuid) on commit drop;
grant all on ataque, antes, creado to authenticated;
set local role authenticated;

insert into creado select (public.create_staff_order(gen_random_uuid(), nombre, apellido, null, false, notas,
  '[{"dish_id":"99999999-9999-4999-8999-999999999991","quantity":2}]'::jsonb)->>'id')::uuid from ataque;
select is((select count(*) from public.orders), (select pedidos + 1 from antes), 'al crear, la tabla de pedidos sigue intacta');
select results_eq('select customer_name, customer_lastname, notes from public.orders where id = (select id from creado)',
  'select nombre, apellido, notas from ataque', 'el texto se guarda tal cual, sin ejecutarse');
select is((select total from public.orders where id = (select id from creado)), 4000::numeric, 'y el total no cambia');

select lives_ok($$select public.update_order((select id from creado), 0, nombre, apellido, null, notas || nombre,
  (select jsonb_agg(jsonb_build_object('id', i.id, 'quantity', 1)) from public.order_items i where i.order_id = (select id from creado)))
  from ataque$$, 'al editar tampoco se ejecuta');
select is((select notes from public.orders where id = (select id from creado)), (select notas || nombre from ataque), 'queda como texto');
select is((select total from public.orders where id = (select id from creado)), 2000::numeric, 'con el total que corresponde');

select throws_ok($$select public.update_order((select id from creado), 1, 'Ana', 'Paz', '+549388''; drop table public.orders; --', null, '[]')$$,
  '22023', 'Teléfono inválido', 'un teléfono con SQL se rechaza');
select throws_ok($$select public.create_staff_order(gen_random_uuid(), 'Ana', 'Paz', null, false, null,
  '[{"dish_id":"1 or 1=1","quantity":1}]')$$, '22P02', null, 'un plato con SQL en el id se rechaza');

insert into public.dishes(name, description, price, side_selection, max_standard_sides)
  select nombre, notas, 1, 'NONE', 0 from ataque;
select is((select description from public.dishes where name = (select nombre from ataque)), (select notas from ataque), 'en un plato queda como texto');
insert into public.sides(name) select nombre from ataque;
select is((select count(*)::int from public.sides where name = (select nombre from ataque)), 1, 'y en una guarnición también');
select ok(to_regclass('public.orders') is not null and to_regclass('public.dishes') is not null, 'no se borró ninguna tabla');

select * from finish();
rollback;
