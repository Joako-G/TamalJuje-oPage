--
-- Baseline del esquema.
--
-- Crea la base completa desde cero: esquemas, extensiones, tablas, funciones,
-- triggers, politicas RLS, grants y el bucket de storage con sus politicas.
--
-- Se aplica unicamente sobre una base vacia: crea tipos, politicas e indices sin
-- guarda de existencia, asi que reaplicarlo sobre una base que ya tiene el esquema
-- falla. Para una base que ya lo tiene, marcarlo como aplicado con
-- `supabase migration repair --status applied 202607140000` en vez de ejecutarlo.
--
-- Reemplaza a las migraciones 202607140001 a 202607140004, que modificaban tablas
-- que ninguna migracion creaba. Con ellas sola no se podia levantar la base desde
-- una vacia, y por eso no se podia crear un entorno de prueba.
--
-- Generado con `supabase db dump` contra el proyecto, mas la seccion de storage que
-- ese comando no vuelca. Refleja el estado real del esquema, no una reconstruccion.
--




SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "private";


ALTER SCHEMA "private" OWNER TO "postgres";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."order_status" AS ENUM (
    'EN_PREPARACION',
    'LISTO',
    'ENTREGADO'
);


ALTER TYPE "public"."order_status" OWNER TO "postgres";


CREATE TYPE "public"."payment_status" AS ENUM (
    'PENDIENTE',
    'PAGADO'
);


ALTER TYPE "public"."payment_status" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."authorize_order_item"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_dish public.dishes%rowtype;
begin
  if tg_op = 'INSERT' then
    select * into v_dish from public.dishes where id = new.dish_id;
    if not found then raise exception 'Plato inexistente' using errcode='23503'; end if;
    new.dish_name := v_dish.name; new.unit_price := v_dish.price; new.price := v_dish.price;
  else
    new.dish_id := old.dish_id; new.dish_name := old.dish_name;
    new.unit_price := old.unit_price; new.price := old.unit_price;
  end if;
  new.subtotal := new.unit_price * new.quantity;
  return new;
end; $$;


ALTER FUNCTION "private"."authorize_order_item"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."create_order"("p_source" "text", "p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_phone" "text", "p_consent" boolean, "p_notes" "text", "p_items" "jsonb", "p_payment_status" "text", "p_actor" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare v_order_id uuid; v_item jsonb; v_item_id uuid; v_dish public.dishes%rowtype; v_side_id uuid; v_side public.sides%rowtype; v_side_ids uuid[]; v_qty integer;
begin
  if p_idempotency_key is null then raise exception 'Falta idempotency_key' using errcode='22023'; end if;
  select id into v_order_id from public.orders where idempotency_key=p_idempotency_key;
  if found then return private.order_response(v_order_id); end if;
  if char_length(btrim(p_customer_name)) not between 2 and 80 or char_length(btrim(p_customer_lastname)) not between 2 and 80 then raise exception 'Nombre inválido' using errcode='22023'; end if;
  if p_source='WEB' and (p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' or not p_consent) then raise exception 'Teléfono o consentimiento inválido' using errcode='22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then raise exception 'Pedido vacío o demasiado grande' using errcode='22023'; end if;
  insert into public.orders(customer_name, customer_lastname, total, status, payment_status, source, customer_phone_e164, whatsapp_consent, whatsapp_consent_at, idempotency_key, notes, expires_at, created_by)
  values(btrim(p_customer_name), btrim(p_customer_lastname), 0, case when p_source='WEB' then 'PENDIENTE_CONFIRMACION' else 'EN_PREPARACION' end,
    p_payment_status, p_source, p_phone, p_consent, case when p_consent then now() end, p_idempotency_key, nullif(btrim(p_notes),''), case when p_source='WEB' then now()+interval '30 minutes' end, p_actor)
  on conflict (idempotency_key) where idempotency_key is not null do nothing returning id into v_order_id;
  if v_order_id is null then select id into v_order_id from public.orders where idempotency_key=p_idempotency_key; return private.order_response(v_order_id); end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty < 1 or v_qty > 50 then raise exception 'Cantidad inválida' using errcode='22023'; end if;
    select * into v_dish from public.dishes where id=(v_item->>'dish_id')::uuid and enabled and menu_day and archived_at is null;
    if not found then raise exception 'Plato no disponible' using errcode='22023'; end if;
    select coalesce(array_agg(distinct x::uuid), array[]::uuid[]) into v_side_ids from jsonb_array_elements_text(coalesce(v_item->'side_ids','[]'::jsonb)) x;
    if cardinality(v_side_ids) > v_dish.max_standard_sides or (v_dish.side_selection='REQUIRED' and cardinality(v_side_ids)<1) then raise exception 'Selección de guarniciones inválida' using errcode='22023'; end if;
    if cardinality(v_side_ids) <> jsonb_array_length(coalesce(v_item->'side_ids','[]'::jsonb)) then raise exception 'Guarniciones repetidas' using errcode='22023'; end if;
    insert into public.order_items(order_id,dish_id,quantity,price,subtotal,dish_name,unit_price) values(v_order_id,v_dish.id,v_qty,v_dish.price,v_dish.price*v_qty,v_dish.name,v_dish.price) returning id into v_item_id;
    if cardinality(v_side_ids)>0 then
      for v_side_id in select unnest(v_side_ids) loop
        select * into v_side from public.sides where id=v_side_id and is_available and archived_at is null;
        if not found then raise exception 'Guarnición no disponible' using errcode='22023'; end if;
        insert into public.order_item_sides(order_item_id,side_id,side_name,kind,position)
        values(v_item_id,v_side.id,v_side.name,'STANDARD',array_position(v_side_ids,v_side_id));
      end loop;
      update public.order_items set side_id_1=v_side_ids[1], side_name_1=(select name from public.sides where id=v_side_ids[1]), side_id_2=v_side_ids[2], side_name_2=(select name from public.sides where id=v_side_ids[2]) where id=v_item_id;
    end if;
  end loop;
  return private.order_response(v_order_id);
end; $_$;


ALTER FUNCTION "private"."create_order"("p_source" "text", "p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_phone" "text", "p_consent" boolean, "p_notes" "text", "p_items" "jsonb", "p_payment_status" "text", "p_actor" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."enforce_active_staff_limit"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if new.active and (tg_op = 'INSERT' or not old.active) and
     (select count(*) from public.staff_members where active) >= 3 then
    raise exception 'Solo se permiten tres operadores activos' using errcode = '23514';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."enforce_active_staff_limit"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."is_active_staff"("p_user_id" "uuid" DEFAULT "auth"."uid"()) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists(select 1 from public.staff_members s where s.user_id = p_user_id and s.active);
$$;


ALTER FUNCTION "private"."is_active_staff"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."order_response"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'status', o.status, 'payment_status', o.payment_status,
    'total', o.total, 'source', o.source,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'dish_id', i.dish_id, 'dish_name', i.dish_name, 'quantity', i.quantity,
      'unit_price', i.unit_price, 'subtotal', i.subtotal,
      'sides', coalesce((select jsonb_agg(jsonb_build_object('id', s.side_id, 'name', s.side_name, 'kind', s.kind, 'position', s.position) order by s.kind desc, s.position)
                         from public.order_item_sides s where s.order_item_id=i.id), '[]'::jsonb)
    ) order by i.id) from public.order_items i where i.order_id=o.id), '[]'::jsonb)
  ) from public.orders o where o.id=p_order_id;
$$;


ALTER FUNCTION "private"."order_response"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."protect_order_total"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if tg_op = 'INSERT' then new.total := 0;
  elsif new.total is distinct from old.total and pg_trigger_depth() < 2 then new.total := old.total;
  end if;
  return new;
end; $$;


ALTER FUNCTION "private"."protect_order_total"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."recalculate_order_total"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_order_id uuid := coalesce(new.order_id, old.order_id);
begin
  update public.orders set total = coalesce((select sum(subtotal) from public.order_items where order_id=v_order_id),0), updated_at=now()
  where id=v_order_id;
  return coalesce(new, old);
end; $$;


ALTER FUNCTION "private"."recalculate_order_total"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."record_order_audit_history"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_source text;
begin
  if tg_op = 'INSERT' then
    v_source := coalesce(new.source, 'SYSTEM');
    insert into public.order_status_history(order_id, from_status, to_status, changed_by, source)
    values(new.id, null, new.status, new.last_status_changed_by, v_source);
    insert into public.order_payment_history(order_id, from_status, to_status, changed_by, source)
    values(new.id, null, new.payment_status, new.payment_updated_by, v_source);
  else
    v_source := coalesce(new.source, old.source, 'SYSTEM');
    if new.status is distinct from old.status then
      insert into public.order_status_history(order_id, from_status, to_status, changed_by, source)
      values(new.id, old.status, new.status, new.last_status_changed_by, v_source);
    end if;
    if new.payment_status is distinct from old.payment_status then
      insert into public.order_payment_history(order_id, from_status, to_status, changed_by, source)
      values(new.id, old.payment_status, new.payment_status, new.payment_updated_by, v_source);
    end if;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."record_order_audit_history"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."set_business_audit_fields"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_actor uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, v_actor);
    new.updated_by := coalesce(new.updated_by, v_actor);
  else
    new.created_by := old.created_by;
    new.updated_by := coalesce(v_actor, new.updated_by, old.updated_by);
    new.updated_at := now();
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."set_business_audit_fields"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."set_order_audit_fields"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
    if new.payment_status is distinct from old.payment_status then
      new.payment_updated_by := v_actor;
      new.payment_updated_at := now();
    end if;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."set_order_audit_fields"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin new.updated_at = now(); return new; end; $$;


ALTER FUNCTION "private"."set_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_public_reservation_rate_limit"("p_fingerprint" "text", "p_limit" integer DEFAULT 10) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_count integer; v_window timestamptz:=date_trunc('hour',now());
begin
  insert into private.public_reservation_rate_limits(fingerprint,window_start,request_count) values(p_fingerprint,v_window,1)
  on conflict(fingerprint,window_start) do update set request_count=private.public_reservation_rate_limits.request_count+1 returning request_count into v_count;
  delete from private.public_reservation_rate_limits where window_start<now()-interval '48 hours';
  return v_count<=greatest(1,least(p_limit,100));
end; $$;


ALTER FUNCTION "public"."consume_public_reservation_rate_limit"("p_fingerprint" "text", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_staff_order"("p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_customer_phone_e164" "text", "p_whatsapp_consent" boolean, "p_notes" "text", "p_items" "jsonb", "p_paid" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not private.is_active_staff(auth.uid()) then raise exception 'Acceso denegado' using errcode='42501'; end if;
  return private.create_order('MOBILE',p_idempotency_key,p_customer_name,p_customer_lastname,p_customer_phone_e164,p_whatsapp_consent,p_notes,p_items,case when p_paid then 'PAGADO' else 'PENDIENTE' end,auth.uid());
end; $$;


ALTER FUNCTION "public"."create_staff_order"("p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_customer_phone_e164" "text", "p_whatsapp_consent" boolean, "p_notes" "text", "p_items" "jsonb", "p_paid" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_web_reservation"("p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_customer_phone_e164" "text", "p_whatsapp_consent" boolean, "p_notes" "text", "p_items" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.create_order('WEB',p_idempotency_key,p_customer_name,p_customer_lastname,p_customer_phone_e164,p_whatsapp_consent,p_notes,p_items,'PENDIENTE',null);
$$;


ALTER FUNCTION "public"."create_web_reservation"("p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_customer_phone_e164" "text", "p_whatsapp_consent" boolean, "p_notes" "text", "p_items" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."expire_pending_reservations"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_count integer;
begin
  if auth.role()<>'service_role' and not private.is_active_staff(auth.uid()) then raise exception 'Acceso denegado' using errcode='42501'; end if;
  with changed as (update public.orders set status='EXPIRADO',updated_at=now() where status='PENDIENTE_CONFIRMACION' and expires_at<now() returning id)
  select count(*) into v_count from changed; return v_count;
end; $$;


ALTER FUNCTION "public"."expire_pending_reservations"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_manual_payment_status"("p_order_id" "uuid", "p_payment_status" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not private.is_active_staff(auth.uid()) then raise exception 'Acceso denegado' using errcode='42501'; end if;
  if p_payment_status not in ('PENDIENTE','PAGADO','ANULADO') then raise exception 'Estado de pago inválido' using errcode='22023'; end if;
  update public.orders set payment_status=p_payment_status,updated_by=auth.uid(),updated_at=now() where id=p_order_id;
  if not found then raise exception 'Pedido inexistente' using errcode='P0002'; end if;
  return private.order_response(p_order_id);
end; $$;


ALTER FUNCTION "public"."set_manual_payment_status"("p_order_id" "uuid", "p_payment_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."transition_order_status"("p_order_id" "uuid", "p_new_status" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_old text;
begin
  if not private.is_active_staff(auth.uid()) then raise exception 'Acceso denegado' using errcode='42501'; end if;
  select status into v_old from public.orders where id=p_order_id for update;
  if not found then raise exception 'Pedido inexistente' using errcode='P0002'; end if;
  if not ((v_old='PENDIENTE_CONFIRMACION' and p_new_status in ('CONFIRMADO','RECHAZADO','EXPIRADO')) or (v_old='CONFIRMADO' and p_new_status in ('EN_PREPARACION','CANCELADO')) or (v_old='EN_PREPARACION' and p_new_status in ('LISTO','CANCELADO')) or (v_old='LISTO' and p_new_status in ('ENTREGADO','CANCELADO'))) then raise exception 'Transición inválida' using errcode='22023'; end if;
  update public.orders set status=p_new_status, confirmed_by=case when p_new_status='CONFIRMADO' then auth.uid() else confirmed_by end, updated_by=auth.uid(), updated_at=now() where id=p_order_id;
  return private.order_response(p_order_id);
end; $$;


ALTER FUNCTION "public"."transition_order_status"("p_order_id" "uuid", "p_new_status" "text") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "private"."public_reservation_rate_limits" (
    "fingerprint" "text" NOT NULL,
    "window_start" timestamp with time zone NOT NULL,
    "request_count" integer DEFAULT 1 NOT NULL
);


ALTER TABLE "private"."public_reservation_rate_limits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."dish_sides" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "dish_id" "uuid" NOT NULL,
    "side_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "is_default" boolean DEFAULT false NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."dish_sides" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."dishes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "price" numeric(10,2) NOT NULL,
    "enabled" boolean DEFAULT true NOT NULL,
    "created_at" timestamp without time zone DEFAULT "now"(),
    "image_url" "text" DEFAULT 'https://zlnmntihkqxpcnrjzqdo.supabase.co/storage/v1/object/public/dishes/logo.jpeg'::"text",
    "menu_day" boolean DEFAULT true NOT NULL,
    "allows_extra_side" boolean DEFAULT false NOT NULL,
    "side_selection" "text" DEFAULT 'REQUIRED'::"text" NOT NULL,
    "max_standard_sides" smallint DEFAULT 2 NOT NULL,
    "archived_at" timestamp with time zone,
    "created_by" "uuid",
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "dishes_price_nonnegative" CHECK (("price" >= (0)::numeric)),
    CONSTRAINT "dishes_side_selection_valid" CHECK (((("side_selection" = 'NONE'::"text") AND ("max_standard_sides" = 0)) OR (("side_selection" = 'REQUIRED'::"text") AND (("max_standard_sides" >= 1) AND ("max_standard_sides" <= 2)))))
);


ALTER TABLE "public"."dishes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_item_sides" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "side_id" "uuid",
    "side_name" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "position" smallint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "order_item_sides_kind_check" CHECK (("kind" = ANY (ARRAY['STANDARD'::"text", 'EXTRA'::"text"]))),
    CONSTRAINT "order_item_sides_position_check" CHECK ((("position" >= 1) AND ("position" <= 2)))
);


ALTER TABLE "public"."order_item_sides" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "dish_id" "uuid" NOT NULL,
    "quantity" integer NOT NULL,
    "price" numeric(10,2) NOT NULL,
    "subtotal" numeric(10,2) NOT NULL,
    "side_id_1" "uuid",
    "side_id_2" "uuid",
    "side_name_1" "text",
    "side_name_2" "text",
    "extra_side_id" "uuid",
    "extra_side_name" "text",
    "dish_name" "text" NOT NULL,
    "unit_price" numeric NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "order_items_prices_nonnegative" CHECK ((("unit_price" >= (0)::numeric) AND ("price" >= (0)::numeric) AND ("subtotal" >= (0)::numeric))),
    CONSTRAINT "order_items_quantity_positive" CHECK (("quantity" > 0))
);


ALTER TABLE "public"."order_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_payment_history" (
    "id" bigint NOT NULL,
    "order_id" "uuid" NOT NULL,
    "from_status" "text",
    "to_status" "text" NOT NULL,
    "changed_by" "uuid",
    "source" "text" DEFAULT 'SYSTEM'::"text" NOT NULL,
    "reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "order_payment_history_source_check" CHECK (("source" = ANY (ARRAY['WEB'::"text", 'MOBILE'::"text", 'SYSTEM'::"text"]))),
    CONSTRAINT "order_payment_history_to_status_check" CHECK (("to_status" = ANY (ARRAY['PENDIENTE'::"text", 'PAGADO'::"text", 'ANULADO'::"text"])))
);


ALTER TABLE "public"."order_payment_history" OWNER TO "postgres";


ALTER TABLE "public"."order_payment_history" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."order_payment_history_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."order_status_history" (
    "id" bigint NOT NULL,
    "order_id" "uuid" NOT NULL,
    "from_status" "text",
    "to_status" "text" NOT NULL,
    "changed_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "reason" "text",
    "source" "text" DEFAULT 'SYSTEM'::"text" NOT NULL,
    CONSTRAINT "order_status_history_source_check" CHECK (("source" = ANY (ARRAY['WEB'::"text", 'MOBILE'::"text", 'SYSTEM'::"text"])))
);


ALTER TABLE "public"."order_status_history" OWNER TO "postgres";


ALTER TABLE "public"."order_status_history" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."order_status_history_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_number" integer NOT NULL,
    "customer_name" "text" NOT NULL,
    "customer_lastname" "text" NOT NULL,
    "total" numeric(10,2) DEFAULT 0 NOT NULL,
    "status" "text" DEFAULT 'EN_PREPARACION'::"text" NOT NULL,
    "payment_status" "text" DEFAULT 'PENDIENTE'::"text" NOT NULL,
    "created_at" timestamp without time zone DEFAULT "now"(),
    "source" "text" DEFAULT 'MOBILE'::"text" NOT NULL,
    "customer_phone_e164" "text",
    "whatsapp_consent" boolean DEFAULT false NOT NULL,
    "whatsapp_consent_at" timestamp with time zone,
    "idempotency_key" "uuid",
    "notes" "text",
    "service_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "expires_at" timestamp with time zone,
    "created_by" "uuid",
    "confirmed_by" "uuid",
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_status_changed_by" "uuid",
    "last_status_changed_at" timestamp with time zone,
    "payment_updated_by" "uuid",
    "payment_updated_at" timestamp with time zone,
    "sale_completed_by" "uuid",
    "sale_completed_at" timestamp with time zone,
    "cancelled_by" "uuid",
    "cancelled_at" timestamp with time zone,
    CONSTRAINT "orders_payment_status_valid" CHECK (("payment_status" = ANY (ARRAY['PENDIENTE'::"text", 'PAGADO'::"text", 'ANULADO'::"text"]))),
    CONSTRAINT "orders_phone_valid" CHECK ((("customer_phone_e164" IS NULL) OR ("customer_phone_e164" ~ '^\+[1-9][0-9]{7,14}$'::"text"))),
    CONSTRAINT "orders_source_valid" CHECK (("source" = ANY (ARRAY['WEB'::"text", 'MOBILE'::"text"]))),
    CONSTRAINT "orders_status_valid" CHECK (("status" = ANY (ARRAY['PENDIENTE_CONFIRMACION'::"text", 'CONFIRMADO'::"text", 'EN_PREPARACION'::"text", 'LISTO'::"text", 'ENTREGADO'::"text", 'CANCELADO'::"text", 'RECHAZADO'::"text", 'EXPIRADO'::"text"])))
);


ALTER TABLE "public"."orders" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."orders_order_number_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."orders_order_number_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."orders_order_number_seq" OWNED BY "public"."orders"."order_number";



CREATE TABLE IF NOT EXISTS "public"."sides" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "is_available" boolean DEFAULT true NOT NULL,
    "archived_at" timestamp with time zone,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."sides" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."staff_members" (
    "user_id" "uuid" NOT NULL,
    "display_name" "text" NOT NULL,
    "active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "staff_members_display_name_check" CHECK ((("char_length"("btrim"("display_name")) >= 2) AND ("char_length"("btrim"("display_name")) <= 80)))
);


ALTER TABLE "public"."staff_members" OWNER TO "postgres";


ALTER TABLE ONLY "public"."orders" ALTER COLUMN "order_number" SET DEFAULT "nextval"('"public"."orders_order_number_seq"'::"regclass");



ALTER TABLE ONLY "private"."public_reservation_rate_limits"
    ADD CONSTRAINT "public_reservation_rate_limits_pkey" PRIMARY KEY ("fingerprint", "window_start");



ALTER TABLE ONLY "public"."dish_sides"
    ADD CONSTRAINT "dish_sides_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."dishes"
    ADD CONSTRAINT "dishes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_item_sides"
    ADD CONSTRAINT "order_item_sides_order_item_id_kind_position_key" UNIQUE ("order_item_id", "kind", "position");



ALTER TABLE ONLY "public"."order_item_sides"
    ADD CONSTRAINT "order_item_sides_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_payment_history"
    ADD CONSTRAINT "order_payment_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_status_history"
    ADD CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sides"
    ADD CONSTRAINT "sides_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."staff_members"
    ADD CONSTRAINT "staff_members_pkey" PRIMARY KEY ("user_id");



CREATE INDEX "dish_sides_created_by_idx" ON "public"."dish_sides" USING "btree" ("created_by") WHERE ("created_by" IS NOT NULL);



CREATE INDEX "dish_sides_dish_idx" ON "public"."dish_sides" USING "btree" ("dish_id");



CREATE UNIQUE INDEX "dish_sides_dish_side_uidx" ON "public"."dish_sides" USING "btree" ("dish_id", "side_id");



CREATE INDEX "dish_sides_side_idx" ON "public"."dish_sides" USING "btree" ("side_id");



CREATE INDEX "dish_sides_updated_by_idx" ON "public"."dish_sides" USING "btree" ("updated_by") WHERE ("updated_by" IS NOT NULL);



CREATE INDEX "dishes_created_by_idx" ON "public"."dishes" USING "btree" ("created_by") WHERE ("created_by" IS NOT NULL);



CREATE INDEX "dishes_updated_by_idx" ON "public"."dishes" USING "btree" ("updated_by") WHERE ("updated_by" IS NOT NULL);



CREATE INDEX "order_item_sides_item_idx" ON "public"."order_item_sides" USING "btree" ("order_item_id");



CREATE INDEX "order_item_sides_side_idx" ON "public"."order_item_sides" USING "btree" ("side_id") WHERE ("side_id" IS NOT NULL);



CREATE INDEX "order_items_created_by_idx" ON "public"."order_items" USING "btree" ("created_by") WHERE ("created_by" IS NOT NULL);



CREATE INDEX "order_items_dish_idx" ON "public"."order_items" USING "btree" ("dish_id");



CREATE INDEX "order_items_extra_side_idx" ON "public"."order_items" USING "btree" ("extra_side_id") WHERE ("extra_side_id" IS NOT NULL);



CREATE INDEX "order_items_order_idx" ON "public"."order_items" USING "btree" ("order_id");



CREATE INDEX "order_items_side_1_idx" ON "public"."order_items" USING "btree" ("side_id_1") WHERE ("side_id_1" IS NOT NULL);



CREATE INDEX "order_items_side_2_idx" ON "public"."order_items" USING "btree" ("side_id_2") WHERE ("side_id_2" IS NOT NULL);



CREATE INDEX "order_items_updated_by_idx" ON "public"."order_items" USING "btree" ("updated_by") WHERE ("updated_by" IS NOT NULL);



CREATE INDEX "order_payment_history_changed_by_idx" ON "public"."order_payment_history" USING "btree" ("changed_by") WHERE ("changed_by" IS NOT NULL);



CREATE INDEX "order_payment_history_order_idx" ON "public"."order_payment_history" USING "btree" ("order_id", "created_at" DESC);



CREATE INDEX "order_status_history_changed_by_idx" ON "public"."order_status_history" USING "btree" ("changed_by") WHERE ("changed_by" IS NOT NULL);



CREATE INDEX "order_status_history_order_idx" ON "public"."order_status_history" USING "btree" ("order_id", "created_at" DESC);



CREATE INDEX "orders_cancelled_by_idx" ON "public"."orders" USING "btree" ("cancelled_by") WHERE ("cancelled_by" IS NOT NULL);



CREATE INDEX "orders_confirmed_by_idx" ON "public"."orders" USING "btree" ("confirmed_by") WHERE ("confirmed_by" IS NOT NULL);



CREATE INDEX "orders_created_at_idx" ON "public"."orders" USING "btree" ("created_at" DESC);



CREATE INDEX "orders_created_by_idx" ON "public"."orders" USING "btree" ("created_by") WHERE ("created_by" IS NOT NULL);



CREATE UNIQUE INDEX "orders_idempotency_uidx" ON "public"."orders" USING "btree" ("idempotency_key") WHERE ("idempotency_key" IS NOT NULL);



CREATE INDEX "orders_last_status_changed_by_idx" ON "public"."orders" USING "btree" ("last_status_changed_by") WHERE ("last_status_changed_by" IS NOT NULL);



CREATE INDEX "orders_payment_updated_by_idx" ON "public"."orders" USING "btree" ("payment_updated_by") WHERE ("payment_updated_by" IS NOT NULL);



CREATE INDEX "orders_sale_completed_by_idx" ON "public"."orders" USING "btree" ("sale_completed_by") WHERE ("sale_completed_by" IS NOT NULL);



CREATE INDEX "orders_service_status_idx" ON "public"."orders" USING "btree" ("service_date" DESC, "status");



CREATE INDEX "orders_updated_by_idx" ON "public"."orders" USING "btree" ("updated_by") WHERE ("updated_by" IS NOT NULL);



CREATE INDEX "sides_created_by_idx" ON "public"."sides" USING "btree" ("created_by") WHERE ("created_by" IS NOT NULL);



CREATE INDEX "sides_updated_by_idx" ON "public"."sides" USING "btree" ("updated_by") WHERE ("updated_by" IS NOT NULL);



CREATE OR REPLACE TRIGGER "dish_sides_business_audit" BEFORE INSERT OR UPDATE ON "public"."dish_sides" FOR EACH ROW EXECUTE FUNCTION "private"."set_business_audit_fields"();



CREATE OR REPLACE TRIGGER "dishes_business_audit" BEFORE INSERT OR UPDATE ON "public"."dishes" FOR EACH ROW EXECUTE FUNCTION "private"."set_business_audit_fields"();



CREATE OR REPLACE TRIGGER "dishes_updated_at" BEFORE UPDATE ON "public"."dishes" FOR EACH ROW EXECUTE FUNCTION "private"."set_updated_at"();



CREATE OR REPLACE TRIGGER "order_items_authoritative_price" BEFORE INSERT OR UPDATE ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."authorize_order_item"();



CREATE OR REPLACE TRIGGER "order_items_business_audit" BEFORE INSERT OR UPDATE ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."set_business_audit_fields"();



CREATE OR REPLACE TRIGGER "order_items_recalculate_total" AFTER INSERT OR DELETE OR UPDATE ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."recalculate_order_total"();



CREATE OR REPLACE TRIGGER "orders_business_audit" BEFORE INSERT OR UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."set_order_audit_fields"();



CREATE OR REPLACE TRIGGER "orders_business_audit_history" AFTER INSERT OR UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."record_order_audit_history"();



CREATE OR REPLACE TRIGGER "orders_protect_total" BEFORE INSERT OR UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."protect_order_total"();



CREATE OR REPLACE TRIGGER "sides_business_audit" BEFORE INSERT OR UPDATE ON "public"."sides" FOR EACH ROW EXECUTE FUNCTION "private"."set_business_audit_fields"();



CREATE OR REPLACE TRIGGER "sides_updated_at" BEFORE UPDATE ON "public"."sides" FOR EACH ROW EXECUTE FUNCTION "private"."set_updated_at"();



CREATE OR REPLACE TRIGGER "staff_active_limit" BEFORE INSERT OR UPDATE OF "active" ON "public"."staff_members" FOR EACH ROW EXECUTE FUNCTION "private"."enforce_active_staff_limit"();



CREATE OR REPLACE TRIGGER "staff_updated_at" BEFORE UPDATE ON "public"."staff_members" FOR EACH ROW EXECUTE FUNCTION "private"."set_updated_at"();



ALTER TABLE ONLY "public"."dish_sides"
    ADD CONSTRAINT "dish_sides_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."dish_sides"
    ADD CONSTRAINT "dish_sides_dish_id_fkey" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."dish_sides"
    ADD CONSTRAINT "dish_sides_side_id_fkey" FOREIGN KEY ("side_id") REFERENCES "public"."sides"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."dish_sides"
    ADD CONSTRAINT "dish_sides_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."dishes"
    ADD CONSTRAINT "dishes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."dishes"
    ADD CONSTRAINT "dishes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."order_item_sides"
    ADD CONSTRAINT "order_item_sides_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_item_sides"
    ADD CONSTRAINT "order_item_sides_side_id_fkey" FOREIGN KEY ("side_id") REFERENCES "public"."sides"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_dish_id_fkey" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_extra_side_id_fkey" FOREIGN KEY ("extra_side_id") REFERENCES "public"."sides"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_side_id_1_fkey" FOREIGN KEY ("side_id_1") REFERENCES "public"."sides"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_side_id_2_fkey" FOREIGN KEY ("side_id_2") REFERENCES "public"."sides"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."order_payment_history"
    ADD CONSTRAINT "order_payment_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."order_payment_history"
    ADD CONSTRAINT "order_payment_history_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_status_history"
    ADD CONSTRAINT "order_status_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."order_status_history"
    ADD CONSTRAINT "order_status_history_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_last_status_changed_by_fkey" FOREIGN KEY ("last_status_changed_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_payment_updated_by_fkey" FOREIGN KEY ("payment_updated_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_sale_completed_by_fkey" FOREIGN KEY ("sale_completed_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."sides"
    ADD CONSTRAINT "sides_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."sides"
    ADD CONSTRAINT "sides_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."staff_members"
    ADD CONSTRAINT "staff_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "catalog_dish_sides_anon_read" ON "public"."dish_sides" FOR SELECT TO "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."dishes" "d"
  WHERE (("d"."id" = "dish_sides"."dish_id") AND "d"."enabled" AND "d"."menu_day" AND ("d"."archived_at" IS NULL)))));



CREATE POLICY "catalog_dishes_anon_read" ON "public"."dishes" FOR SELECT TO "anon" USING (("enabled" AND "menu_day" AND ("archived_at" IS NULL)));



CREATE POLICY "catalog_sides_anon_read" ON "public"."sides" FOR SELECT TO "anon" USING (("is_available" AND ("archived_at" IS NULL)));



ALTER TABLE "public"."dish_sides" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "dish_sides_staff_all" ON "public"."dish_sides" TO "authenticated" USING ("private"."is_active_staff"()) WITH CHECK ("private"."is_active_staff"());



ALTER TABLE "public"."dishes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "dishes_staff_all" ON "public"."dishes" TO "authenticated" USING ("private"."is_active_staff"()) WITH CHECK ("private"."is_active_staff"());



CREATE POLICY "order_history_staff_read" ON "public"."order_status_history" FOR SELECT TO "authenticated" USING ("private"."is_active_staff"());



ALTER TABLE "public"."order_item_sides" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_item_sides_staff_all" ON "public"."order_item_sides" TO "authenticated" USING ("private"."is_active_staff"()) WITH CHECK ("private"."is_active_staff"());



ALTER TABLE "public"."order_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_items_staff_all" ON "public"."order_items" TO "authenticated" USING ("private"."is_active_staff"()) WITH CHECK ("private"."is_active_staff"());



ALTER TABLE "public"."order_payment_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_payment_history_staff_read" ON "public"."order_payment_history" FOR SELECT TO "authenticated" USING ("private"."is_active_staff"());



ALTER TABLE "public"."order_status_history" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "orders_staff_all" ON "public"."orders" TO "authenticated" USING ("private"."is_active_staff"()) WITH CHECK ("private"."is_active_staff"());



ALTER TABLE "public"."sides" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sides_staff_all" ON "public"."sides" TO "authenticated" USING ("private"."is_active_staff"()) WITH CHECK ("private"."is_active_staff"());



ALTER TABLE "public"."staff_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "staff_members_self_read" ON "public"."staff_members" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."dish_sides";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."dishes";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."order_items";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."orders";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";






















































































































































REVOKE ALL ON FUNCTION "private"."is_active_staff"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."is_active_staff"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."is_active_staff"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."consume_public_reservation_rate_limit"("p_fingerprint" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_public_reservation_rate_limit"("p_fingerprint" "text", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_staff_order"("p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_customer_phone_e164" "text", "p_whatsapp_consent" boolean, "p_notes" "text", "p_items" "jsonb", "p_paid" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_staff_order"("p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_customer_phone_e164" "text", "p_whatsapp_consent" boolean, "p_notes" "text", "p_items" "jsonb", "p_paid" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_staff_order"("p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_customer_phone_e164" "text", "p_whatsapp_consent" boolean, "p_notes" "text", "p_items" "jsonb", "p_paid" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_web_reservation"("p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_customer_phone_e164" "text", "p_whatsapp_consent" boolean, "p_notes" "text", "p_items" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_web_reservation"("p_idempotency_key" "uuid", "p_customer_name" "text", "p_customer_lastname" "text", "p_customer_phone_e164" "text", "p_whatsapp_consent" boolean, "p_notes" "text", "p_items" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."expire_pending_reservations"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."expire_pending_reservations"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."expire_pending_reservations"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_manual_payment_status"("p_order_id" "uuid", "p_payment_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_manual_payment_status"("p_order_id" "uuid", "p_payment_status" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_manual_payment_status"("p_order_id" "uuid", "p_payment_status" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."transition_order_status"("p_order_id" "uuid", "p_new_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."transition_order_status"("p_order_id" "uuid", "p_new_status" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."transition_order_status"("p_order_id" "uuid", "p_new_status" "text") TO "service_role";


















GRANT ALL ON TABLE "public"."dish_sides" TO "anon";
GRANT ALL ON TABLE "public"."dish_sides" TO "authenticated";
GRANT ALL ON TABLE "public"."dish_sides" TO "service_role";



GRANT ALL ON TABLE "public"."dishes" TO "anon";
GRANT ALL ON TABLE "public"."dishes" TO "authenticated";
GRANT ALL ON TABLE "public"."dishes" TO "service_role";



GRANT ALL ON TABLE "public"."order_item_sides" TO "anon";
GRANT ALL ON TABLE "public"."order_item_sides" TO "authenticated";
GRANT ALL ON TABLE "public"."order_item_sides" TO "service_role";



GRANT ALL ON TABLE "public"."order_items" TO "anon";
GRANT ALL ON TABLE "public"."order_items" TO "authenticated";
GRANT ALL ON TABLE "public"."order_items" TO "service_role";



GRANT ALL ON TABLE "public"."order_payment_history" TO "anon";
GRANT ALL ON TABLE "public"."order_payment_history" TO "authenticated";
GRANT ALL ON TABLE "public"."order_payment_history" TO "service_role";



GRANT ALL ON SEQUENCE "public"."order_payment_history_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."order_payment_history_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."order_payment_history_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."order_status_history" TO "anon";
GRANT ALL ON TABLE "public"."order_status_history" TO "authenticated";
GRANT ALL ON TABLE "public"."order_status_history" TO "service_role";



GRANT ALL ON SEQUENCE "public"."order_status_history_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."order_status_history_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."order_status_history_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."orders" TO "anon";
GRANT ALL ON TABLE "public"."orders" TO "authenticated";
GRANT ALL ON TABLE "public"."orders" TO "service_role";



GRANT ALL ON SEQUENCE "public"."orders_order_number_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."orders_order_number_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."orders_order_number_seq" TO "service_role";



GRANT ALL ON TABLE "public"."sides" TO "anon";
GRANT ALL ON TABLE "public"."sides" TO "authenticated";
GRANT ALL ON TABLE "public"."sides" TO "service_role";



GRANT ALL ON TABLE "public"."staff_members" TO "anon";
GRANT ALL ON TABLE "public"."staff_members" TO "authenticated";
GRANT ALL ON TABLE "public"."staff_members" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";

































--
-- Storage: bucket de imagenes de platos y sus politicas.
--
-- Esta seccion no sale de `supabase db dump`, que solo vuelca el esquema public.
-- Se agrega al baseline para que la base se pueda reconstruir completa desde cero.
--

-- do update, no do nothing: si el bucket ya existe hay que afirmar su
-- configuracion igual. Con do nothing, un bucket preexistente mal configurado
-- queda tal cual y la migracion informa exito.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dishes', 'dishes', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public            = excluded.public,
      file_size_limit   = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "dishes_storage_staff_insert" on storage.objects;
create policy "dishes_storage_staff_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'dishes' and private.is_active_staff());

drop policy if exists "dishes_storage_staff_update" on storage.objects;
create policy "dishes_storage_staff_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'dishes' and private.is_active_staff())
  with check (bucket_id = 'dishes' and private.is_active_staff());

drop policy if exists "dishes_storage_staff_delete" on storage.objects;
create policy "dishes_storage_staff_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'dishes' and private.is_active_staff());

--
-- Privilegios que el volcado no emite
--
-- pg_dump escribe los privilegios como un diff contra lo predeterminado: revoca
-- FROM PUBLIC, pero no emite nada contra los roles que ya tenian el permiso por
-- default privileges. En Supabase, anon y authenticated reciben execute sobre
-- toda funcion nueva de public por esa via, asi que estos revokes se perdieron al
-- volcar el esquema. Sin ellos anon puede ejecutar el limitador de pedidos
-- publicos, que no verifica rol por su cuenta, e inflar el contador de cualquier
-- huella hasta dejar a otro cliente sin poder reservar.

revoke all on schema private from public, anon, authenticated;

revoke all on function public.consume_public_reservation_rate_limit(text, integer) from public, anon, authenticated;
grant execute on function public.consume_public_reservation_rate_limit(text, integer) to service_role;

revoke all on function public.expire_pending_reservations() from public, anon;
grant execute on function public.expire_pending_reservations() to authenticated, service_role;

revoke all on function public.transition_order_status(uuid, text) from public, anon;
grant execute on function public.transition_order_status(uuid, text) to authenticated, service_role;
