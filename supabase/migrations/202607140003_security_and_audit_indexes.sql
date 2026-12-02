-- Close default function grants and index the audit dimensions used by reports.
revoke all on function public.expire_pending_reservations() from public, anon;
grant execute on function public.expire_pending_reservations() to authenticated, service_role;

create index if not exists dishes_created_by_idx on public.dishes(created_by) where created_by is not null;
create index if not exists dishes_updated_by_idx on public.dishes(updated_by) where updated_by is not null;
create index if not exists sides_created_by_idx on public.sides(created_by) where created_by is not null;
create index if not exists sides_updated_by_idx on public.sides(updated_by) where updated_by is not null;
create index if not exists dish_sides_created_by_idx on public.dish_sides(created_by) where created_by is not null;
create index if not exists dish_sides_updated_by_idx on public.dish_sides(updated_by) where updated_by is not null;
create index if not exists order_items_created_by_idx on public.order_items(created_by) where created_by is not null;
create index if not exists order_items_updated_by_idx on public.order_items(updated_by) where updated_by is not null;
create index if not exists orders_created_by_idx on public.orders(created_by) where created_by is not null;
create index if not exists orders_confirmed_by_idx on public.orders(confirmed_by) where confirmed_by is not null;
create index if not exists orders_updated_by_idx on public.orders(updated_by) where updated_by is not null;
create index if not exists orders_last_status_changed_by_idx on public.orders(last_status_changed_by) where last_status_changed_by is not null;
create index if not exists orders_payment_updated_by_idx on public.orders(payment_updated_by) where payment_updated_by is not null;
create index if not exists orders_sale_completed_by_idx on public.orders(sale_completed_by) where sale_completed_by is not null;
create index if not exists orders_cancelled_by_idx on public.orders(cancelled_by) where cancelled_by is not null;
create index if not exists order_status_history_changed_by_idx on public.order_status_history(changed_by) where changed_by is not null;
create index if not exists order_payment_history_changed_by_idx on public.order_payment_history(changed_by) where changed_by is not null;
