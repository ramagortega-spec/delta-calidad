-- Delta · Fase A: recepción de materias primas, agenda por frecuencia, bitácora del DT
-- y documentos verificables (informe mensual del DT y carpeta de inspección).
-- Requiere haber aplicado antes 20261210_seguridad_carga.sql, 20261211_carga_foto.sql y
-- 20261211_login_dt.sql. Se puede correr más de una vez (idempotente).
-- Qué hace:
--   1. Puntos de control con frecuencia (diaria, semanal, mensual) y nuevo tipo 'reception'.
--   2. Tabla reception_logs: recepción de materias primas, append-only, hora del servidor.
--   3. CAPAs con origen 'reception_alert' (recepción rechazada o con observaciones).
--   4. Tabla dt_activities: bitácora del DT (CAA art. 17, Res. Conj. 6/2025). Append-only.
--   5. Tabla issued_documents: cada informe o carpeta emitido, con el hash de los registros
--      que cubre. Permite verificar con un QR que el documento no fue alterado.
-- Aplicar en Supabase (SQL editor) ANTES de desplegar el código nuevo.

-- 1. Frecuencia y tipo 'reception' en puntos de control ---------------------
alter table public.checkpoints
  add column if not exists frequency text not null default 'diaria';
alter table public.checkpoints drop constraint if exists checkpoints_frequency_chk;
alter table public.checkpoints add constraint checkpoints_frequency_chk
  check (frequency in ('diaria', 'semanal', 'mensual'));
comment on column public.checkpoints.daily_target is
  'Cantidad de registros esperados por período (el período lo define frequency).';

-- Reemplaza cualquier check existente sobre control_type (el nombre depende de cómo se creó).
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
  check (control_type in ('temperature', 'poes', 'capa', 'reception'));

-- 2. Recepción de materias primas -------------------------------------------
create table if not exists public.reception_logs (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  checkpoint_id uuid not null references public.checkpoints(id) on delete restrict,
  operator_id uuid references public.operators(id),
  operator_name text not null,
  supplier text not null check (length(trim(supplier)) > 0),
  product text not null check (length(trim(product)) > 0),
  lot text,
  expiry_date date,
  quantity text,
  recorded_temp numeric,
  min_allowed numeric,
  max_allowed numeric,
  temp_out_of_range boolean not null default false,
  transport_ok boolean not null,
  packaging_ok boolean not null,
  label_ok boolean not null,
  accepted boolean not null,
  rejection_reason text,
  notes text,
  recorded_at timestamptz not null default now(),
  constraint reception_logs_rejection_chk
    check (accepted or coalesce(trim(rejection_reason), '') <> '')
);
create index if not exists reception_logs_plant_time on public.reception_logs (plant_id, recorded_at desc);
alter table public.reception_logs enable row level security;

drop trigger if exists reception_logs_immutable on public.reception_logs;
create trigger reception_logs_immutable before update or delete on public.reception_logs
  for each row execute function public.forbid_mutation();
drop trigger if exists reception_logs_server_time on public.reception_logs;
create trigger reception_logs_server_time before insert on public.reception_logs
  for each row execute function public.stamp_server_time();

drop policy if exists reception_logs_member_read on public.reception_logs;
create policy reception_logs_member_read on public.reception_logs
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.reception_logs from anon;
revoke insert, update, delete on public.reception_logs from authenticated;
grant select on public.reception_logs to authenticated;

-- 3. CAPAs desde recepción ---------------------------------------------------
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
  check (source in ('manual', 'temperature_alert', 'poes_alert', 'reception_alert'));

-- 4. Bitácora del DT ---------------------------------------------------------
create table if not exists public.dt_activities (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  user_id uuid references auth.users(id),
  author_name text not null,
  activity_date date not null,
  kind text not null check (kind in
    ('visita', 'capacitacion', 'auditoria_interna', 'revision_registros', 'reunion', 'tramite', 'otro')),
  description text not null check (length(trim(description)) > 0),
  created_at timestamptz not null default now()
);
create index if not exists dt_activities_plant_date on public.dt_activities (plant_id, activity_date desc);
alter table public.dt_activities enable row level security;

create or replace function public.stamp_created_at() returns trigger language plpgsql as $$
begin
  new.created_at := now();
  return new;
end $$;

drop trigger if exists dt_activities_immutable on public.dt_activities;
create trigger dt_activities_immutable before update or delete on public.dt_activities
  for each row execute function public.forbid_mutation();
drop trigger if exists dt_activities_server_time on public.dt_activities;
create trigger dt_activities_server_time before insert on public.dt_activities
  for each row execute function public.stamp_created_at();

drop policy if exists dt_activities_member_read on public.dt_activities;
create policy dt_activities_member_read on public.dt_activities
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.dt_activities from anon;
revoke insert, update, delete on public.dt_activities from authenticated;
grant select on public.dt_activities to authenticated;

-- 5. Documentos emitidos y verificables -------------------------------------
create table if not exists public.issued_documents (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  kind text not null check (kind in ('informe_dt', 'carpeta')),
  period_from timestamptz not null,
  period_to timestamptz not null,
  issued_by uuid references auth.users(id),
  issued_by_name text not null,
  issued_at timestamptz not null default now(),
  content_hash text not null,
  record_count int not null,
  summary jsonb not null default '{}'::jsonb,
  constraint issued_documents_period_chk check (period_from <= period_to)
);
create index if not exists issued_documents_plant_time on public.issued_documents (plant_id, issued_at desc);
alter table public.issued_documents enable row level security;

-- issued_at lo fija el servidor de aplicación (es el corte del hash) y debe ser <= now().
create or replace function public.issued_documents_guard() returns trigger language plpgsql as $$
begin
  if new.issued_at > now() then
    raise exception 'issued_at no puede estar en el futuro';
  end if;
  if new.issued_at < now() - interval '10 minutes' then
    raise exception 'issued_at no puede ser anterior a la emisión';
  end if;
  return new;
end $$;

drop trigger if exists issued_documents_immutable on public.issued_documents;
create trigger issued_documents_immutable before update or delete on public.issued_documents
  for each row execute function public.forbid_mutation();
drop trigger if exists issued_documents_guard_trg on public.issued_documents;
create trigger issued_documents_guard_trg before insert on public.issued_documents
  for each row execute function public.issued_documents_guard();

drop policy if exists issued_documents_member_read on public.issued_documents;
create policy issued_documents_member_read on public.issued_documents
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.issued_documents from anon;
revoke insert, update, delete on public.issued_documents from authenticated;
grant select on public.issued_documents to authenticated;
