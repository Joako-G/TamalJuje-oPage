-- The payment history also records the method, and changing the method of a delivered and
-- paid order is an ADMIN call. See docs/SDD_V2.md sections 4 and 8.
--
-- The daily cash report adds up by method, but the triggers only looked at payment_status:
-- moving a paid order from EFECTIVO to TRANSFERENCIA left no record of who did it.

-- Null in the rows written before this migration: the method was not recorded.
alter table public.order_payment_history
  add column from_method text,
  add column to_method text;

create or replace function private.record_order_audit_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_source text;
begin
  if tg_op = 'INSERT' then
    v_source := coalesce(new.source, 'SYSTEM');
    insert into public.order_status_history(order_id, from_status, to_status, changed_by, source)
    values(new.id, null, new.status, new.last_status_changed_by, v_source);
    insert into public.order_payment_history(order_id, from_status, to_status, from_method, to_method, changed_by, source)
    values(new.id, null, new.payment_status, null, new.payment_method, new.payment_updated_by, v_source);
  else
    v_source := coalesce(new.source, old.source, 'SYSTEM');
    if new.status is distinct from old.status then
      insert into public.order_status_history(order_id, from_status, to_status, changed_by, source)
      values(new.id, old.status, new.status, new.last_status_changed_by, v_source);
    end if;
    if new.payment_status is distinct from old.payment_status
       or new.payment_method is distinct from old.payment_method then
      insert into public.order_payment_history(order_id, from_status, to_status, from_method, to_method, changed_by, source)
      values(new.id, old.payment_status, new.payment_status, old.payment_method, new.payment_method,
        new.payment_updated_by, v_source);
    end if;
  end if;
  return new;
end;
$$;

-- payment_updated_by is whoever made the last payment change, and the method counts as one.
create or replace function private.set_order_audit_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, v_actor);
    new.updated_by := coalesce(new.updated_by, v_actor);
    new.last_status_changed_by := coalesce(new.last_status_changed_by, v_actor);
    new.last_status_changed_at := coalesce(new.last_status_changed_at, now());
    new.payment_updated_by := coalesce(new.payment_updated_by, v_actor);
    new.payment_updated_at := coalesce(new.payment_updated_at, now());
  else
    new.created_by := old.created_by;
    new.updated_by := coalesce(v_actor, new.updated_by, old.updated_by);
    new.updated_at := now();
    if new.status is distinct from old.status then
      new.last_status_changed_by := v_actor;
      new.last_status_changed_at := now();
      if new.status = 'ENTREGADO' then
        new.sale_completed_by := v_actor;
        new.sale_completed_at := now();
      elsif new.status in ('CANCELADO','RECHAZADO','EXPIRADO') then
        new.cancelled_by := v_actor;
        new.cancelled_at := now();
      end if;
    end if;
    if new.payment_status is distinct from old.payment_status
       or new.payment_method is distinct from old.payment_method then
      new.payment_updated_by := v_actor;
      new.payment_updated_at := now();
    end if;
  end if;
  return new;
end;
$$;

-- Same signature as in 202701010001, so the existing grants are kept.
create or replace function public.set_manual_payment_status(
  p_order_id uuid, p_payment_status text, p_payment_method text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_method text; v_status text; v_old_payment text; v_old_method text;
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

  select status, payment_status, payment_method into v_status, v_old_payment, v_old_method
    from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido inexistente' using errcode = 'P0002';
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
