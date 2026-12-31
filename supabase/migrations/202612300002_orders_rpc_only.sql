-- Orders change only through the RPCs, which check the role, the payment and who is
-- preparing the order, and leave a record in the history tables.
-- See docs/SDD_V2.md sections 4 and 12.4.
--
-- The previous policies were "for all" to any active staff member, so a PEDIDOS could use
-- the token of their session to deliver an unpaid order, mark a payment or delete orders.
-- They were kept only for the Expo app, which writes to the tables and is no longer used.

drop policy if exists orders_staff_all on public.orders;
drop policy if exists order_items_staff_all on public.order_items;
drop policy if exists order_item_sides_staff_all on public.order_item_sides;

create policy orders_staff_read on public.orders
  for select to authenticated using (private.is_active_staff());
create policy order_items_staff_read on public.order_items
  for select to authenticated using (private.is_active_staff());
create policy order_item_sides_staff_read on public.order_item_sides
  for select to authenticated using (private.is_active_staff());

-- Without a write policy RLS already blocks writes, but an update or a delete would report
-- success with zero rows. Without the privilege it fails with a clear error, and TRUNCATE,
-- which RLS does not cover, is closed too. The RPCs run as their owner and are not affected.
revoke insert, update, delete, truncate on
  public.orders, public.order_items, public.order_item_sides,
  public.order_status_history, public.order_payment_history
from anon, authenticated;
