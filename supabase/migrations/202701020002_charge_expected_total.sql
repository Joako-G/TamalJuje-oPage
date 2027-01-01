-- Charging states the total that was on screen. Now that an order can be edited, someone could
-- charge the old total while another person changes it, and the order would end up paid for
-- an amount nobody received. See docs/SDD_V2.md section 7.3.

-- A new parameter is a new signature: keeping the old one would make the calls ambiguous.
-- It is optional, so the panel already published keeps working. The rest is the same as in
-- 202701010002.
drop function public.set_manual_payment_status(uuid, text, text);

create function public.set_manual_payment_status(
  p_order_id uuid, p_payment_status text, p_payment_method text default null,
  p_expected_total numeric default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_method text; v_status text; v_old_payment text; v_old_method text; v_total numeric;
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

  select status, payment_status, payment_method, total into v_status, v_old_payment, v_old_method, v_total
    from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido inexistente' using errcode = 'P0002';
  end if;
  if p_payment_status = 'PAGADO' and p_expected_total <> v_total then
    raise exception 'El total del pedido cambió. Revisarlo antes de cobrar.' using errcode = '55006';
  end if;
  v_method := coalesce(p_payment_method, v_old_method);

  if v_status = 'ENTREGADO' and not private.has_staff_role('ADMIN') then
    if p_payment_status <> 'PAGADO' then
      raise exception 'Solo un ADMIN puede revertir el pago de un pedido ya entregado' using errcode = '42501';
    end if;
    -- An order delivered without payment can still be charged by anyone, with any method.
    if v_old_payment = 'PAGADO' and v_method is distinct from v_old_method then
      raise exception 'Solo un ADMIN puede cambiar el método de pago de un pedido ya entregado' using errcode = '42501';
    end if;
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

revoke all on function public.set_manual_payment_status(uuid, text, text, numeric) from public, anon;
grant execute on function public.set_manual_payment_status(uuid, text, text, numeric) to authenticated;
