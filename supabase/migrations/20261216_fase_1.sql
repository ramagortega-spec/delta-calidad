-- Delta · Fase 1 comercial: registros BPM que faltaban, prueba gratis, cobro por planta y link
-- temporal para el inspector.
-- Requiere haber aplicado antes todas las migraciones anteriores (hasta 20261215_avisos_grants.sql).
-- Se puede correr más de una vez (idempotente).
-- Qué hace:
--   1. Nuevos tipos de punto de control: plagas, agua, calibracion, capacitacion, alergenos, carnets.
--   2. Tabla bpm_logs: un registro por control BPM, append-only, hora del servidor. Las firmas de los
--      asistentes a una capacitación (PIN de cada uno) quedan en `firmas`.
--   3. CAPAs con origen 'bpm_alert' (plagas con actividad, agua fuera de rango, termómetro fuera de
--      tolerancia, cambio de línea no conforme).
--   4. Plan de cada planta: prueba gratis, suscripción de Mercado Pago (columnas en plants) y
--      registro de eventos de cobro (plan_eventos).
--   5. Altas desde la web (prueba gratis): registro de intentos para limitar abusos.
--   6. Links de inspección: enlace de solo lectura que vence (48 h por defecto) y registro de
--      cada vez que se abre.
-- Aplicar en Supabase (SQL editor) ANTES de desplegar el código nuevo.

-- 1. Nuevos tipos de punto de control -----------------------------------------
do $$
declare r record;
begin
  for r in select con.conname from pg_constraint con
           join pg_class rel on rel.oid = con.conrelid
           join pg_namespace ns on ns.oid = rel.relnamespace
           where ns.nspname = 'public' and rel.relname = 'checkpoints' and con.contype = 'c'
             and pg_get_constraintdef(con.oid) ilike '%control_type%'
  loop
    execute format('alter table public.checkpoints drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.checkpoints add constraint checkpoints_control_type_chk
  check (control_type in ('temperature', 'poes', 'capa', 'reception',
                          'plagas', 'agua', 'calibracion', 'capacitacion', 'alergenos', 'carnets'));
comment on column public.checkpoints.min_temp is
  'Límite inferior. Temperatura (°C) en temperatura y recepción; cloro libre (mg/L) en agua.';
comment on column public.checkpoints.max_temp is
  'Límite superior. Temperatura (°C) en temperatura y recepción; cloro libre (mg/L) en agua; '
  'tolerancia ± (°C) en calibración de termómetros.';

-- 2. Registros BPM -------------------------------------------------------------
create table if not exists public.bpm_logs (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  checkpoint_id uuid not null references public.checkpoints(id) on delete restrict,
  control_type text not null check (control_type in
    ('plagas', 'agua', 'calibracion', 'capacitacion', 'alergenos', 'carnets')),
  operator_id uuid references public.operators(id),
  operator_name text not null,
  -- Valores del formulario (los campos de cada tipo están en src/lib/bpm.ts).
  data jsonb not null default '{}'::jsonb,
  -- Límites del punto de control al momento de cargar (copia, no referencia).
  min_allowed numeric,
  max_allowed numeric,
  conforme boolean not null,
  -- Lo no conforme, en texto, tal como lo evaluó el servidor.
  fallas text[] not null default '{}',
  resumen text not null check (length(trim(resumen)) > 0),
  -- Capacitación: asistentes que firmaron con su PIN [{operator_id, name}] y los que no tienen PIN.
  firmas jsonb not null default '[]'::jsonb,
  notes text,
  recorded_at timestamptz not null default now()
);
create index if not exists bpm_logs_plant_time on public.bpm_logs (plant_id, recorded_at desc);
create index if not exists bpm_logs_checkpoint_time on public.bpm_logs (checkpoint_id, recorded_at desc);
alter table public.bpm_logs enable row level security;

-- El tipo del registro tiene que coincidir con el del punto de control, y ser de la misma planta.
create or replace function public.bpm_logs_check() returns trigger language plpgsql as $$
declare v_cp checkpoints%rowtype;
begin
  select * into v_cp from checkpoints where id = new.checkpoint_id;
  if v_cp.id is null or v_cp.plant_id <> new.plant_id then
    raise exception 'El punto de control no es de esta planta';
  end if;
  if v_cp.control_type <> new.control_type then
    raise exception 'El registro (%) no coincide con el tipo del punto de control (%)', new.control_type, v_cp.control_type;
  end if;
  return new;
end $$;

drop trigger if exists bpm_logs_check_trg on public.bpm_logs;
create trigger bpm_logs_check_trg before insert on public.bpm_logs
  for each row execute function public.bpm_logs_check();
drop trigger if exists bpm_logs_immutable on public.bpm_logs;
create trigger bpm_logs_immutable before update or delete on public.bpm_logs
  for each row execute function public.forbid_mutation();
drop trigger if exists bpm_logs_server_time on public.bpm_logs;
create trigger bpm_logs_server_time before insert on public.bpm_logs
  for each row execute function public.stamp_server_time();

drop policy if exists bpm_logs_member_read on public.bpm_logs;
create policy bpm_logs_member_read on public.bpm_logs
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.bpm_logs from anon;
revoke insert, update, delete on public.bpm_logs from authenticated;
grant select on public.bpm_logs to authenticated;

-- 3. CAPAs desde registros BPM ----------------------------------------------------
do $$
declare r record;
begin
  for r in select con.conname from pg_constraint con
           join pg_class rel on rel.oid = con.conrelid
           join pg_namespace ns on ns.oid = rel.relnamespace
           where ns.nspname = 'public' and rel.relname = 'capas' and con.contype = 'c'
             and pg_get_constraintdef(con.oid) ilike '%source%'
  loop
    execute format('alter table public.capas drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.capas add constraint capas_source_chk
  check (source in ('manual', 'temperature_alert', 'poes_alert', 'reception_alert', 'bpm_alert'));

-- 4. Plan de cada planta -------------------------------------------------------------
-- plan_estado:
--   manual     alta hecha por el administrador, sin cobro automático (las plantas existentes).
--   prueba     prueba gratis hasta prueba_hasta.
--   pendiente  el dueño empezó la suscripción en Mercado Pago y falta que la autorice.
--   activa     suscripción autorizada en Mercado Pago.
--   pausada    suscripción pausada en Mercado Pago.
--   cancelada  suscripción cancelada.
alter table public.plants
  add column if not exists rubro text,
  add column if not exists plan_estado text not null default 'manual',
  add column if not exists prueba_hasta timestamptz,
  add column if not exists mp_preapproval_id text,
  add column if not exists plan_actualizado timestamptz;
alter table public.plants drop constraint if exists plants_plan_estado_chk;
alter table public.plants add constraint plants_plan_estado_chk
  check (plan_estado in ('manual', 'prueba', 'pendiente', 'activa', 'pausada', 'cancelada'));
create unique index if not exists plants_mp_preapproval on public.plants (mp_preapproval_id)
  where mp_preapproval_id is not null;

-- Cada cambio de plan y cada aviso de Mercado Pago queda registrado. Solo service role.
create table if not exists public.plan_eventos (
  id bigserial primary key,
  plant_id uuid references public.plants(id) on delete set null,
  origen text not null check (origen in ('alta', 'suscripcion', 'mercadopago', 'manual')),
  estado text,
  mp_id text,
  detalle jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists plan_eventos_plant_time on public.plan_eventos (plant_id, created_at desc);
alter table public.plan_eventos enable row level security;
revoke all on public.plan_eventos from anon, authenticated;
drop trigger if exists plan_eventos_immutable on public.plan_eventos;
create trigger plan_eventos_immutable before update or delete on public.plan_eventos
  for each row execute function public.forbid_mutation();

-- 5. Altas desde la web (prueba gratis) ---------------------------------------------
-- Guarda solo hashes (de la IP y del correo) para limitar intentos. Solo service role.
create table if not exists public.altas_intentos (
  id bigserial primary key,
  ip_hash text not null,
  email_hash text,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists altas_intentos_ip_time on public.altas_intentos (ip_hash, created_at desc);
create index if not exists altas_intentos_time on public.altas_intentos (created_at desc);
alter table public.altas_intentos enable row level security;
revoke all on public.altas_intentos from anon, authenticated;

-- 6. Links de inspección ------------------------------------------------------------
-- El token completo solo lo ve quien lo crea; acá se guarda su SHA-256.
create table if not exists public.inspection_links (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete cascade,
  token_hash text not null unique,
  destinatario text not null check (length(trim(destinatario)) > 0),
  period_from timestamptz not null,
  period_to timestamptz not null,
  created_by uuid references auth.users(id),
  created_by_name text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint inspection_links_period_chk check (period_from <= period_to),
  constraint inspection_links_expiry_chk check (expires_at > created_at and expires_at <= created_at + interval '7 days')
);
create index if not exists inspection_links_plant_time on public.inspection_links (plant_id, created_at desc);
alter table public.inspection_links enable row level security;

-- Solo se puede revocar (una vez); el resto no cambia.
create or replace function public.inspection_links_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Los links de inspección no se borran: revocalos';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    return new;
  end if;
  if new.plant_id is distinct from old.plant_id or new.token_hash is distinct from old.token_hash
     or new.destinatario is distinct from old.destinatario or new.period_from is distinct from old.period_from
     or new.period_to is distinct from old.period_to or new.created_by is distinct from old.created_by
     or new.created_by_name is distinct from old.created_by_name or new.created_at is distinct from old.created_at
     or new.expires_at is distinct from old.expires_at then
    raise exception 'Un link de inspección solo se puede revocar';
  end if;
  if old.revoked_at is not null then
    raise exception 'El link ya estaba revocado';
  end if;
  return new;
end $$;
drop trigger if exists inspection_links_guard_trg on public.inspection_links;
create trigger inspection_links_guard_trg before insert or update or delete on public.inspection_links
  for each row execute function public.inspection_links_guard();

drop policy if exists inspection_links_member_read on public.inspection_links;
create policy inspection_links_member_read on public.inspection_links
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.inspection_links from anon;
revoke insert, update, delete on public.inspection_links from authenticated;
grant select on public.inspection_links to authenticated;

create table if not exists public.inspection_link_views (
  id bigserial primary key,
  link_id uuid not null references public.inspection_links(id) on delete cascade,
  viewed_at timestamptz not null default now()
);
create index if not exists inspection_link_views_link on public.inspection_link_views (link_id, viewed_at desc);
alter table public.inspection_link_views enable row level security;
drop policy if exists inspection_link_views_member_read on public.inspection_link_views;
create policy inspection_link_views_member_read on public.inspection_link_views
  for select to authenticated using (
    exists (select 1 from public.inspection_links l where l.id = link_id and public.is_plant_member(l.plant_id))
  );
revoke all on public.inspection_link_views from anon;
revoke insert, update, delete on public.inspection_link_views from authenticated;
grant select on public.inspection_link_views to authenticated;
drop trigger if exists inspection_link_views_immutable on public.inspection_link_views;
create trigger inspection_link_views_immutable before update or delete on public.inspection_link_views
  for each row execute function public.forbid_mutation();

-- Permisos del service role sobre lo nuevo (por si el proyecto no los da por defecto).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.bpm_logs, public.plan_eventos, public.altas_intentos,
      public.inspection_links, public.inspection_link_views to service_role;
    grant usage, select on sequence public.plan_eventos_id_seq, public.altas_intentos_id_seq,
      public.inspection_link_views_id_seq to service_role;
  end if;
end $$;
