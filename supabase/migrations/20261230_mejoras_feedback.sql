-- Grapalia · Mejoras del feedback de Ramiro (14/12/2026).
-- Se puede correr más de una vez (idempotente). Requiere 20261213 (COAs), 20261218 (fase 3) y
-- 20261228 (autoinspección BPM).
-- Qué hace:
--   1. COAs recibidos por mail: la planta (DT o dueño) puede subir un COA desde el panel. Queda en
--      coas_previos sin enlace de proveedor y con quién lo cargó; el operario lo elige en la
--      recepción igual que los del portal.
--   2. Ficha técnica en cada especificación (archivo en el bucket privado "coas" con su SHA-256).
--   3. Autoinspección BPM: cumple parcialmente, oportunidades de mejora y mejoras observadas, los
--      límites de aceptación con los que se calificó y qué ítems se incluyeron en la CAPA.
--   4. autoinspeccion_config: límites de aceptación que define el responsable de cada planta.
-- Aplicar en Supabase (SQL editor). El código funciona sin esta migración: avisa que falta.

-- 1. COAs cargados por la planta ---------------------------------------------------
alter table public.coas_previos alter column link_id drop not null;
alter table public.coas_previos
  add column if not exists cargado_por uuid references auth.users(id),
  add column if not exists cargado_por_nombre text;

alter table public.coas_previos drop constraint if exists coas_previos_origen_chk;
alter table public.coas_previos add constraint coas_previos_origen_chk
  check (link_id is not null or (cargado_por_nombre is not null and length(trim(cargado_por_nombre)) > 0));

create or replace function public.coas_previos_check() returns trigger language plpgsql as $$
begin
  if new.link_id is not null and not exists (
    select 1 from public.proveedor_links l where l.id = new.link_id and l.plant_id = new.plant_id) then
    raise exception 'El link no es de esta planta';
  end if;
  new.created_at := now();
  return new;
end $$;

-- 2. Ficha técnica de la especificación ---------------------------------------------
alter table public.material_specs
  add column if not exists archivo_path text,
  add column if not exists archivo_sha256 text,
  add column if not exists archivo_media_type text,
  add column if not exists archivo_nombre text;

alter table public.material_specs drop constraint if exists material_specs_archivo_chk;
alter table public.material_specs add constraint material_specs_archivo_chk
  check (archivo_path is null or archivo_sha256 ~ '^[0-9a-f]{64}$');

-- 3. Autoinspección: parciales, notas de mejora, límites usados y CAPA elegida -----------
alter table public.autoinspecciones
  add column if not exists cumple_parcial int not null default 0 check (cumple_parcial >= 0),
  add column if not exists oportunidades_mejora text,
  add column if not exists mejoras_observadas text,
  add column if not exists limites jsonb,
  add column if not exists capa_items jsonb not null default '[]'::jsonb check (jsonb_typeof(capa_items) = 'array');

-- 4. Límites de aceptación por planta -------------------------------------------------
create table if not exists public.autoinspeccion_config (
  plant_id uuid primary key references public.plants(id) on delete cascade,
  umbral_verde int not null default 85 check (umbral_verde between 1 and 100),
  umbral_amarillo int not null default 70 check (umbral_amarillo between 0 and 100),
  valor_parcial int not null default 50 check (valor_parcial between 0 and 100),
  critico_impide_verde boolean not null default true,
  repeticiones_capa int not null default 2 check (repeticiones_capa between 1 and 20),
  criterios jsonb not null default '{}'::jsonb check (jsonb_typeof(criterios) = 'object'),
  updated_by uuid references auth.users(id),
  updated_by_name text,
  updated_at timestamptz not null default now(),
  constraint autoinspeccion_config_umbrales_chk check (umbral_amarillo < umbral_verde)
);

create or replace function public.autoinspeccion_config_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists autoinspeccion_config_touch on public.autoinspeccion_config;
create trigger autoinspeccion_config_touch before insert or update on public.autoinspeccion_config
  for each row execute function public.autoinspeccion_config_touch();

-- RLS: miembros leen, solo el servidor escribe.
alter table public.autoinspeccion_config enable row level security;
drop policy if exists autoinspeccion_config_member_read on public.autoinspeccion_config;
create policy autoinspeccion_config_member_read on public.autoinspeccion_config
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.autoinspeccion_config from anon;
revoke insert, update, delete on public.autoinspeccion_config from authenticated;
grant select on public.autoinspeccion_config to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.autoinspeccion_config to service_role;
    grant select, insert on public.coas_previos to service_role;
    grant select, insert, update on public.material_specs to service_role;
  end if;
end $$;

-- Que la API vea las columnas nuevas enseguida.
notify pgrst, 'reload schema';
