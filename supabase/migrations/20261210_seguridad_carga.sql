-- Delta · Seguridad e integridad de la carga por QR (punto 1 del acuerdo de factibilidad)
-- Qué hace:
--   1. Operarios con PIN (hash bcrypt) por planta, con bloqueo ante intentos fallidos.
--   2. Revoca toda escritura anónima sobre registros (solo el servidor escribe, con service role).
--   3. Registros append-only: sin UPDATE ni DELETE, hora fijada por el servidor.
--   4. Correcciones como enmiendas que referencian al registro original.
--   5. CAPAs: el contenido original no se puede modificar; solo cambia el estado.
-- Aplicar en Supabase (SQL editor o `supabase db push`) ANTES de desplegar el código nuevo.

create extension if not exists pgcrypto;

-- 1. Operarios -------------------------------------------------------------
create table if not exists public.operators (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete cascade,
  name text not null,
  pin_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.operators enable row level security;
-- Sin políticas: ni anon ni authenticated leen ni escriben. Solo service role.

create table if not exists public.pin_attempts (
  id bigserial primary key,
  plant_id uuid not null references public.plants(id) on delete cascade,
  ok boolean not null,
  attempted_at timestamptz not null default now()
);
create index if not exists pin_attempts_plant_time on public.pin_attempts (plant_id, attempted_at desc);
alter table public.pin_attempts enable row level security;

-- Alta de operario. Uso (SQL editor): select public.create_operator('slug-planta', 'Juan Pérez', '4821');
create or replace function public.create_operator(p_plant_slug text, p_name text, p_pin text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_plant uuid; v_id uuid;
begin
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'El PIN debe tener 4 a 6 dígitos'; end if;
  select id into v_plant from plants where slug = p_plant_slug;
  if v_plant is null then raise exception 'Planta % no encontrada', p_plant_slug; end if;
  if exists (select 1 from operators o where o.plant_id = v_plant and o.active and o.pin_hash = crypt(p_pin, o.pin_hash)) then
    raise exception 'Ese PIN ya lo usa otro operario de la planta';
  end if;
  insert into operators (plant_id, name, pin_hash) values (v_plant, trim(p_name), crypt(p_pin, gen_salt('bf')))
  returning id into v_id;
  return v_id;
end $$;

-- Verificación de PIN con bloqueo: 10 fallos en 15 minutos bloquean la planta 15 minutos.
create or replace function public.verify_operator_pin(p_plant_id uuid, p_pin text)
returns table (operator_id uuid, operator_name text, locked boolean)
language plpgsql security definer set search_path = public, extensions as $$
declare v_fails int; v_op operators%rowtype;
begin
  select count(*) into v_fails from pin_attempts
   where plant_id = p_plant_id and not ok and attempted_at > now() - interval '15 minutes';
  if v_fails >= 10 then
    return query select null::uuid, null::text, true; return;
  end if;
  select * into v_op from operators o
   where o.plant_id = p_plant_id and o.active and o.pin_hash = crypt(p_pin, o.pin_hash) limit 1;
  insert into pin_attempts (plant_id, ok) values (p_plant_id, v_op.id is not null);
  return query select v_op.id, v_op.name, false;
end $$;

revoke all on function public.create_operator(text, text, text) from public, anon, authenticated;
revoke all on function public.verify_operator_pin(uuid, text) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.create_operator(text, text, text) to service_role;
    grant execute on function public.verify_operator_pin(uuid, text) to service_role;
  end if;
end $$;

-- 2. Columnas de autoría y enmiendas ---------------------------------------
alter table public.temperature_logs
  add column if not exists operator_id uuid references public.operators(id),
  add column if not exists amends_id uuid references public.temperature_logs(id),
  add column if not exists amendment_reason text;
alter table public.poes_logs
  add column if not exists operator_id uuid references public.operators(id),
  add column if not exists amends_id uuid references public.poes_logs(id),
  add column if not exists amendment_reason text;
alter table public.capas
  add column if not exists reported_by_operator_id uuid references public.operators(id);

alter table public.temperature_logs drop constraint if exists temperature_logs_amendment_reason_chk;
alter table public.temperature_logs add constraint temperature_logs_amendment_reason_chk
  check (amends_id is null or coalesce(trim(amendment_reason), '') <> '');
alter table public.poes_logs drop constraint if exists poes_logs_amendment_reason_chk;
alter table public.poes_logs add constraint poes_logs_amendment_reason_chk
  check (amends_id is null or coalesce(trim(amendment_reason), '') <> '');

-- 3. Quitar escritura anónima ----------------------------------------------
-- Borra toda política de escritura existente en las tablas de registros (cualquiera sea su nombre).
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public'
             and tablename in ('temperature_logs', 'poes_logs', 'capas')
             and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

alter table public.temperature_logs enable row level security;
alter table public.poes_logs enable row level security;
alter table public.capas enable row level security;

-- Lectura: se mantiene pública como en el MVP (el tablero y el PDF leen con la clave pública).
-- PENDIENTE: restringir lectura al DT autenticado de cada planta (login de DT).
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='temperature_logs' and cmd='SELECT') then
    create policy temperature_logs_read on public.temperature_logs for select using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='poes_logs' and cmd='SELECT') then
    create policy poes_logs_read on public.poes_logs for select using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='capas' and cmd='SELECT') then
    create policy capas_read on public.capas for select using (true);
  end if;
end $$;

revoke insert, update, delete on public.temperature_logs, public.poes_logs, public.capas from anon, authenticated;

-- 4. Append-only y hora del servidor --------------------------------------
create or replace function public.forbid_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'Los registros de % son inmutables: cargá una enmienda en lugar de editar o borrar', tg_table_name;
end $$;

create or replace function public.stamp_server_time() returns trigger language plpgsql as $$
begin
  new.recorded_at := now();
  return new;
end $$;

drop trigger if exists temperature_logs_immutable on public.temperature_logs;
create trigger temperature_logs_immutable before update or delete on public.temperature_logs
  for each row execute function public.forbid_mutation();
drop trigger if exists poes_logs_immutable on public.poes_logs;
create trigger poes_logs_immutable before update or delete on public.poes_logs
  for each row execute function public.forbid_mutation();

drop trigger if exists temperature_logs_server_time on public.temperature_logs;
create trigger temperature_logs_server_time before insert on public.temperature_logs
  for each row execute function public.stamp_server_time();
drop trigger if exists poes_logs_server_time on public.poes_logs;
create trigger poes_logs_server_time before insert on public.poes_logs
  for each row execute function public.stamp_server_time();

-- 5. CAPAs: el reporte original es inmutable, solo cambia el seguimiento ---
create or replace function public.capas_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las CAPAs no se borran: cerralas con su acción correctiva';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    return new;
  end if;
  if new.plant_id is distinct from old.plant_id
     or new.checkpoint_id is distinct from old.checkpoint_id
     or new.source is distinct from old.source
     or new.title is distinct from old.title
     or new.description is distinct from old.description
     or new.reported_by is distinct from old.reported_by
     or new.reported_by_operator_id is distinct from old.reported_by_operator_id
     or new.created_at is distinct from old.created_at then
    raise exception 'El reporte original de una CAPA no se puede modificar';
  end if;
  new.closed_at := case when new.status = 'cerrada' then coalesce(old.closed_at, now()) else null end;
  return new;
end $$;

drop trigger if exists capas_guard_trg on public.capas;
create trigger capas_guard_trg before insert or update or delete on public.capas
  for each row execute function public.capas_guard();
