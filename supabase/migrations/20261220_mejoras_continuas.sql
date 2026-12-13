-- Mejoras continuas (va después de 20261219_pin_por_telefono.sql). Idempotente.
--   1. record_corrections: correcciones con motivo de recepciones y registros BPM. El registro
--      original no cambia; la corrección queda aparte, firmada y con hora del servidor.
--   2. avisos_enviados acepta el tipo 'capas_vencidas' (CAPAs con fecha límite pasada).
--   3. checkpoints.qr_anteriores: códigos de carteles anulados, para avisar al que escanea uno viejo.
--   4. colas_telefonos: cuántos registros esperan en cada teléfono (lo que el teléfono informa).
--   5. Bucket privado "respaldos" para la copia semanal automática.
-- Sin esta migración Delta sigue andando: cada función nueva se apaga sola.

-- 1. Correcciones de recepciones y BPM ---------------------------------------
create table if not exists public.record_corrections (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id),
  source text not null check (source in ('reception_logs', 'bpm_logs')),
  record_id uuid not null,
  -- true: el registro se cargó por error y no cuenta (queda visible, tachado).
  anula boolean not null default false,
  -- [{ "campo": "lot", "etiqueta": "Lote", "antes": "...", "despues": "..." }]
  campos jsonb not null default '[]'::jsonb,
  reason text not null,
  created_by uuid,
  created_by_name text not null,
  created_at timestamptz not null default now(),
  constraint record_corrections_campos_chk check (jsonb_typeof(campos) = 'array'),
  constraint record_corrections_reason_chk check (length(trim(reason)) >= 5),
  constraint record_corrections_contenido_chk check (anula or jsonb_array_length(campos) > 0)
);
create index if not exists record_corrections_record on public.record_corrections (source, record_id, created_at);
create index if not exists record_corrections_plant_time on public.record_corrections (plant_id, created_at desc);
alter table public.record_corrections enable row level security;

create or replace function public.record_corrections_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_plant uuid;
begin
  new.created_at := now();
  execute format('select plant_id from public.%I where id = $1', new.source)
    into v_plant using new.record_id;
  if v_plant is null or v_plant <> new.plant_id then
    raise exception 'El registro a corregir no existe en esta planta';
  end if;
  return new;
end $$;

drop trigger if exists record_corrections_check_trg on public.record_corrections;
create trigger record_corrections_check_trg before insert on public.record_corrections
  for each row execute function public.record_corrections_check();
drop trigger if exists record_corrections_immutable on public.record_corrections;
create trigger record_corrections_immutable before update or delete on public.record_corrections
  for each row execute function public.forbid_mutation();

drop policy if exists record_corrections_member_read on public.record_corrections;
create policy record_corrections_member_read on public.record_corrections
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.record_corrections from anon;
revoke insert, update, delete on public.record_corrections from authenticated;
grant select on public.record_corrections to authenticated;
grant all on public.record_corrections to service_role;

-- 2. Aviso de CAPAs vencidas ------------------------------------------------
alter table public.avisos_enviados drop constraint if exists avisos_enviados_kind_check;
alter table public.avisos_enviados add constraint avisos_enviados_kind_check
  check (kind in ('desvio', 'recordatorio', 'capas_vencidas'));

-- 3. Carteles QR anulados ---------------------------------------------------
alter table public.checkpoints
  add column if not exists qr_anteriores text[] not null default '{}';
create index if not exists checkpoints_qr_anteriores on public.checkpoints using gin (qr_anteriores);

-- 4. Registros que esperan en los teléfonos ---------------------------------
create table if not exists public.colas_telefonos (
  plant_id uuid not null references public.plants(id),
  -- Huella del teléfono (hash del id al azar que guarda el navegador), no el id en sí.
  dispositivo text not null,
  pendientes integer not null default 0 check (pendientes between 0 and 1000),
  rechazados integer not null default 0 check (rechazados between 0 and 1000),
  mas_viejo timestamptz,
  ultimo_punto text,
  updated_at timestamptz not null default now(),
  primary key (plant_id, dispositivo)
);
alter table public.colas_telefonos enable row level security;
drop policy if exists colas_telefonos_member_read on public.colas_telefonos;
create policy colas_telefonos_member_read on public.colas_telefonos
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.colas_telefonos from anon;
revoke insert, update, delete on public.colas_telefonos from authenticated;
grant select on public.colas_telefonos to authenticated;
grant all on public.colas_telefonos to service_role;

-- 5. Bucket privado para la copia semanal -----------------------------------
-- Sin políticas sobre storage.objects: solo service role sube y lee; el panel pide un link temporal.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('respaldos', 'respaldos', false, 52428800, array['application/json'])
    on conflict (id) do nothing;
  end if;
end $$;
