-- Delta · Carga de planillas en papel por foto + IA
-- Requiere aplicar antes 20261210_seguridad_carga.sql (operators, append-only, capas_guard).
-- Qué hace:
--   1. Tabla photo_imports: cada foto subida, su hash, el modelo usado, lo que extrajo la IA
--      y lo que el operario confirmó. Sin acceso anónimo; no se borra; el contenido original no cambia.
--   2. Bucket privado de Storage "planillas" para las imágenes (solo service role).
--   3. Columnas de origen en registros y CAPAs: origin ('qr' | 'foto'), photo_import_id,
--      fecha/hora y firmante escritos en el papel (paper_recorded_at, paper_operator_name).
--      recorded_at sigue siendo la hora del servidor (momento de la carga digital).
-- Aplicar en Supabase (SQL editor o `supabase db push`) ANTES de desplegar el código nuevo.

-- 1. Importaciones de fotos -------------------------------------------------
create table if not exists public.photo_imports (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  checkpoint_id uuid not null references public.checkpoints(id) on delete restrict,
  control_type text not null,
  operator_id uuid not null references public.operators(id),
  image_path text not null,
  image_sha256 text not null,
  image_media_type text not null,
  model text not null,
  extraction jsonb,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'confirmando', 'confirmada', 'confirmada_parcial', 'descartada', 'error')),
  error_message text,
  confirmed_by_operator_id uuid references public.operators(id),
  confirmed_rows jsonb,
  records_created int,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists photo_imports_plant_time on public.photo_imports (plant_id, created_at desc);
alter table public.photo_imports enable row level security;
-- Sin políticas: ni anon ni authenticated leen ni escriben. Solo service role.
revoke all on public.photo_imports from anon, authenticated;

-- Guardia: no se borra; la foto, la extracción de la IA y la autoría original son inmutables.
-- Solo avanza el estado (pendiente -> confirmando -> confirmada/confirmada_parcial, o -> descartada)
-- y se completan los datos de confirmación una sola vez.
create or replace function public.photo_imports_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las fotos de planillas no se borran';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.confirmed_at := null;
    return new;
  end if;
  if new.id is distinct from old.id
     or new.plant_id is distinct from old.plant_id
     or new.checkpoint_id is distinct from old.checkpoint_id
     or new.control_type is distinct from old.control_type
     or new.operator_id is distinct from old.operator_id
     or new.image_path is distinct from old.image_path
     or new.image_sha256 is distinct from old.image_sha256
     or new.image_media_type is distinct from old.image_media_type
     or new.model is distinct from old.model
     or new.extraction is distinct from old.extraction
     or new.created_at is distinct from old.created_at then
    raise exception 'La foto y su extracción original no se pueden modificar';
  end if;
  if not (
    (old.status = 'pendiente' and new.status in ('confirmando', 'descartada'))
    or (old.status = 'confirmando' and new.status in ('confirmada', 'confirmada_parcial'))
  ) then
    raise exception 'Transición de estado inválida: % -> %', old.status, new.status;
  end if;
  if old.confirmed_rows is not null and new.confirmed_rows is distinct from old.confirmed_rows then
    raise exception 'Las filas confirmadas no se pueden modificar';
  end if;
  if new.status in ('confirmada', 'confirmada_parcial') then
    new.confirmed_at := now();
  end if;
  return new;
end $$;

drop trigger if exists photo_imports_guard_trg on public.photo_imports;
create trigger photo_imports_guard_trg before insert or update or delete on public.photo_imports
  for each row execute function public.photo_imports_guard();

-- 2. Bucket privado para las imágenes --------------------------------------
-- Sin políticas sobre storage.objects para este bucket: solo service role sube y lee.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('planillas', 'planillas', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- 3. Origen de cada registro ------------------------------------------------
alter table public.temperature_logs
  add column if not exists origin text not null default 'qr',
  add column if not exists photo_import_id uuid references public.photo_imports(id),
  add column if not exists paper_recorded_at timestamptz,
  add column if not exists paper_operator_name text;
alter table public.poes_logs
  add column if not exists origin text not null default 'qr',
  add column if not exists photo_import_id uuid references public.photo_imports(id),
  add column if not exists paper_recorded_at timestamptz,
  add column if not exists paper_operator_name text;
alter table public.capas
  add column if not exists origin text not null default 'qr',
  add column if not exists photo_import_id uuid references public.photo_imports(id);

alter table public.temperature_logs drop constraint if exists temperature_logs_origin_chk;
alter table public.temperature_logs add constraint temperature_logs_origin_chk
  check (origin in ('qr', 'foto') and (origin = 'qr' or (photo_import_id is not null and paper_recorded_at is not null)));
alter table public.poes_logs drop constraint if exists poes_logs_origin_chk;
alter table public.poes_logs add constraint poes_logs_origin_chk
  check (origin in ('qr', 'foto') and (origin = 'qr' or (photo_import_id is not null and paper_recorded_at is not null)));
alter table public.capas drop constraint if exists capas_origin_chk;
alter table public.capas add constraint capas_origin_chk
  check (origin in ('qr', 'foto') and (origin = 'qr' or photo_import_id is not null));

create index if not exists temperature_logs_photo on public.temperature_logs (photo_import_id) where photo_import_id is not null;
create index if not exists poes_logs_photo on public.poes_logs (photo_import_id) where photo_import_id is not null;

-- CAPAs: el origen también es parte del reporte original inmutable.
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
     or new.origin is distinct from old.origin
     or new.photo_import_id is distinct from old.photo_import_id
     or new.created_at is distinct from old.created_at then
    raise exception 'El reporte original de una CAPA no se puede modificar';
  end if;
  new.closed_at := case when new.status = 'cerrada' then coalesce(old.closed_at, now()) else null end;
  return new;
end $$;
