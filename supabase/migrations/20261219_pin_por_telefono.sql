-- Delta · PIN: bloqueo por teléfono y cambio de PIN sin perder el historial (2026-12-11)
-- Va después de 20261218_fase_3.sql. Idempotente.
--
-- Problemas que resuelve:
--   1. Antes, 10 PIN equivocados en 15 minutos (de cualquier teléfono) bloqueaban la carga de TODA la
--      planta por 15 minutos: un operario que se equivoca varias veces dejaba sin cargar a los demás.
--      Ahora se bloquea solo el teléfono que se equivocó (5 fallos en 15 minutos). La planta entera se
--      bloquea recién con 20 fallos en 15 minutos (señal de que alguien prueba PIN al azar).
--   2. Si un operario olvidaba el PIN, había que desactivarlo y crear un alta nueva: su historial quedaba
--      partido en dos operarios. Ahora el DT o el dueño le asigna un PIN nuevo y sigue siendo el mismo
--      operario. Queda la fecha y quién lo cambió.
--
-- El código nuevo funciona aunque esta migración no esté aplicada: usa la verificación anterior
-- (bloqueo por planta) y el botón "Cambiar PIN" avisa que falta la migración.

-- 1. Origen del intento: huella (SHA-256 recortado) del teléfono y la IP. No guarda la IP.
alter table public.pin_attempts add column if not exists origen text;
create index if not exists pin_attempts_origen_time
  on public.pin_attempts (plant_id, origen, attempted_at desc) where origen is not null;

create or replace function public.verificar_pin_operario(p_plant_id uuid, p_pin text, p_origen text)
returns table (operator_id uuid, operator_name text, locked boolean, bloqueo text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_origen text := nullif(left(coalesce(p_origen, ''), 64), '');
  v_fails int;
  v_op operators%rowtype;
begin
  if v_origen is not null then
    select count(*) into v_fails from pin_attempts
     where plant_id = p_plant_id and origen = v_origen and not ok
       and attempted_at > now() - interval '15 minutes';
    if v_fails >= 5 then
      return query select null::uuid, null::text, true, 'telefono'::text; return;
    end if;
  end if;
  select count(*) into v_fails from pin_attempts
   where plant_id = p_plant_id and not ok and attempted_at > now() - interval '15 minutes';
  if v_fails >= 20 then
    return query select null::uuid, null::text, true, 'planta'::text; return;
  end if;
  if p_pin !~ '^[0-9]{4,6}$' then
    return query select null::uuid, null::text, false, null::text; return;
  end if;
  select * into v_op from operators o
   where o.plant_id = p_plant_id and o.active and o.pin_hash = crypt(p_pin, o.pin_hash) limit 1;
  insert into pin_attempts (plant_id, ok, origen) values (p_plant_id, v_op.id is not null, v_origen);
  return query select v_op.id, v_op.name, false, null::text;
end $$;

-- 2. Cambio de PIN de un operario activo (mismo operario, mismo historial).
alter table public.operators
  add column if not exists pin_changed_at timestamptz,
  add column if not exists pin_changed_by uuid;

create or replace function public.cambiar_pin_operario(p_plant_id uuid, p_operator_id uuid, p_pin text, p_user uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'El PIN debe tener 4 a 6 dígitos'; end if;
  if not exists (select 1 from operators where id = p_operator_id and plant_id = p_plant_id and active) then
    raise exception 'Operario no encontrado o desactivado';
  end if;
  if exists (select 1 from operators o where o.plant_id = p_plant_id and o.active and o.id <> p_operator_id
               and o.pin_hash = crypt(p_pin, o.pin_hash)) then
    raise exception 'Ese PIN ya lo usa otro operario de la planta';
  end if;
  update operators
     set pin_hash = crypt(p_pin, gen_salt('bf')), pin_changed_at = now(), pin_changed_by = p_user
   where id = p_operator_id and plant_id = p_plant_id;
end $$;

revoke all on function public.verificar_pin_operario(uuid, text, text) from public, anon, authenticated;
revoke all on function public.cambiar_pin_operario(uuid, uuid, text, uuid) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.verificar_pin_operario(uuid, text, text) to service_role;
    grant execute on function public.cambiar_pin_operario(uuid, uuid, text, uuid) to service_role;
  end if;
end $$;
