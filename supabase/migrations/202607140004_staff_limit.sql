-- The business has three equivalent operator seats.
create or replace function private.enforce_active_staff_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.active and (tg_op = 'INSERT' or not old.active) and
     (select count(*) from public.staff_members where active) >= 3 then
    raise exception 'Solo se permiten tres operadores activos' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists staff_active_limit on public.staff_members;
create trigger staff_active_limit before insert or update of active on public.staff_members
for each row execute function private.enforce_active_staff_limit();
