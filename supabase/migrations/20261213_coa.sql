-- Delta · COAs (certificados de análisis) en la recepción de materias primas
-- Requiere 20261212_fase_a.sql. Idempotente.
-- Qué hace:
--   1. Tabla material_specs: especificación por producto (y proveedor opcional) con parámetros
--      y límites, y si exige COA. La edita el DT o el dueño desde el panel.
--   2. Columnas de COA en reception_logs: estado (adjunto / falta / no_aplica), archivo en
--      Storage con su hash, valores del certificado comparados contra la especificación
--      (copia de la especificación usada, para que cambios posteriores no alteren el registro),
--      y si el producto llegó vencido.
--   3. Bucket privado "coas" (solo service role sube y lee; el panel pide un link temporal).
-- Aplicar en Supabase (SQL editor) ANTES de desplegar el código nuevo.

-- 1. Especificaciones ---------------------------------------------------------
create table if not exists public.material_specs (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  product text not null check (length(trim(product)) > 0),
  supplier text,
  coa_required boolean not null default true,
  -- [{ "name": "Humedad", "unit": "%", "min": null, "max": 15 }]
  parameters jsonb not null default '[]'::jsonb check (jsonb_typeof(parameters) = 'array'),
  active boolean not null default true,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists material_specs_plant on public.material_specs (plant_id, active);
alter table public.material_specs enable row level security;

drop policy if exists material_specs_member_read on public.material_specs;
create policy material_specs_member_read on public.material_specs
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.material_specs from anon;
revoke insert, update, delete on public.material_specs from authenticated;
grant select on public.material_specs to authenticated;
do $$
begin
  -- El servidor escribe con service role; en Supabase ya lo tiene por defecto, esto lo asegura.
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update on public.material_specs to service_role;
  end if;
end $$;

create or replace function public.material_specs_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las especificaciones no se borran: desactivalas';
  end if;
  if tg_op = 'UPDATE' and new.plant_id is distinct from old.plant_id then
    raise exception 'Una especificación no cambia de planta';
  end if;
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists material_specs_guard_trg on public.material_specs;
create trigger material_specs_guard_trg before insert or update or delete on public.material_specs
  for each row execute function public.material_specs_guard();

-- 2. COA en cada recepción -----------------------------------------------------
alter table public.reception_logs
  add column if not exists spec_id uuid references public.material_specs(id),
  add column if not exists coa_status text not null default 'no_aplica',
  add column if not exists coa_path text,
  add column if not exists coa_sha256 text,
  add column if not exists coa_media_type text,
  add column if not exists coa_values jsonb,
  add column if not exists coa_out_of_spec boolean not null default false,
  add column if not exists expired_on_arrival boolean not null default false;

alter table public.reception_logs drop constraint if exists reception_logs_coa_chk;
alter table public.reception_logs add constraint reception_logs_coa_chk
  check (coa_status in ('adjunto', 'falta', 'no_aplica')
         and (coa_status <> 'adjunto' or (coa_path is not null and coa_sha256 is not null)));

-- 3. Bucket privado ----------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coas', 'coas', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
