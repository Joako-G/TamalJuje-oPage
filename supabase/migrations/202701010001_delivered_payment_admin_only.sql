-- Taking back the payment of a delivered order is an ADMIN call, like voiding the order.
-- See docs/SDD_V2.md sections 4 and 8.
--
-- Delivery already needs the payment confirmed, but nothing stopped a PEDIDOS from marking
-- an order as paid, delivering it and then setting the payment back to PENDIENTE.
-- Same signature as in 202612020002, so the existing grants are kept.
create or replace function public.set_manual_payment_status(
  p_order_id uuid, p_payment_status text, p_payment_method text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_method text; v_status text;
begin
  if not private.is_active_staff(auth.uid()) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if p_payment_status not in ('PENDIENTE', 'PAGADO', 'ANULADO') then
    raise exception 'Estado de pago inválido' using errcode = '22023';
  end if;
  if p_payment_method is not null
     and p_payment_method not in ('EFECTIVO', 'TRANSFERENCIA', 'MERCADOPAGO') then
    raise exception 'Método de pago inválido' using errcode = '22023';
  end if;

  select coalesce(p_payment_method, payment_method), status into v_method, v_status
    from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido inexistente' using errcode = 'P0002';
  end if;
  if v_status = 'ENTREGADO' and p_payment_status <> 'PAGADO'
     and not private.has_staff_role('ADMIN') then
    raise exception 'Solo un ADMIN puede revertir el pago de un pedido ya entregado' using errcode = '42501';
  end if;
  if p_payment_status = 'PAGADO' and v_method is null then
    raise exception 'Falta el método de pago' using errcode = '22023';
  end if;

  update public.orders
     set payment_status = p_payment_status, payment_method = v_method,
         updated_by = auth.uid(), updated_at = now()
   where id = p_order_id;
  return private.order_response(p_order_id);
end;
$$;
