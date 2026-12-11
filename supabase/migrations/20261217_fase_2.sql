-- Delta · Fase 2: trazabilidad y simulacro de retiro, carga sin conexión, fotos de evidencia.
-- Requiere haber aplicado antes 20261216_fase_1.sql. Se puede correr más de una vez (idempotente).
-- Qué hace:
--   1. Trazabilidad: lotes producidos (lotes_produccion) con las materias primas que usaron
--      (lote_insumos, enlazadas a la recepción) y despachos por cliente (despachos). No se
--      borran ni se editan: un error se anula con motivo y se vuelve a cargar.
--   2. Simulacros de retiro (simulacros_retiro): cada búsqueda guardada, con su resultado y
--      cuánto tardó, para mostrar en la auditoría. Inmutables.
--   3. Carga sin conexión: cada registro puede traer un id de envío (evita duplicados al
--      reintentar) y la hora del teléfono. recorded_at sigue siendo la hora del servidor.
--   4. Fotos de evidencia: foto opcional en el POES (con su SHA-256, como el COA) y fotos al
--      cerrar un desvío (capa_evidencias). Bucket privado 'evidencias'.
-- Aplicar en Supabase (SQL editor) ANTES de desplegar el código nuevo.

-- 0. Guardia común: solo se puede anular (una vez), nunca editar ni borrar -------
create or replace function public.anulable_guard() returns trigger language plpgsql as $$
declare
  o jsonb;
  n jsonb;
begin
  if tg_op = 'DELETE' then
    raise exception 'Los registros de trazabilidad no se borran: anulalos con un motivo';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.anulado_at := null;
    new.anulado_motivo := null;
    new.anulado_por_nombre := null;
    return new;
  end if;
  if old.anulado_at is not null then
    raise exception 'El registro ya estaba anulado';
  end if;
  o := to_jsonb(old) - 'anulado_at' - 'anulado_motivo' - 'anulado_por_nombre';
  n := to_jsonb(new) - 'anulado_at' - 'anulado_motivo' - 'anulado_por_nombre';
  if o is distinct from n then
    raise exception 'Un registro de trazabilidad solo se puede anular';
  end if;
  if new.anulado_motivo is null or length(trim(new.anulado_motivo)) = 0 or new.anulado_por_nombre is null then
    raise exception 'Para anular hace falta el motivo y quién anula';
  end if;
  new.anulado_at := now();
  return new;
end $$;

-- 1. Trazabilidad ------------------------------------------------------------------
create table if not exists public.lotes_produccion (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  codigo text not null check (length(trim(codigo)) > 0),
  producto text not null check (length(trim(producto)) > 0),
  fecha_elaboracion date not null,
  vencimiento date,
  cantidad text,
  notas text,
  creado_por uuid references auth.users(id),
  creado_por_nombre text not null,
  created_at timestamptz not null default now(),
  anulado_at timestamptz,
  anulado_motivo text,
  anulado_por_nombre text
);
create unique index if not exists lotes_produccion_codigo
  on public.lotes_produccion (plant_id, lower(codigo)) where anulado_at is null;
create index if not exists lotes_produccion_plant_fecha on public.lotes_produccion (plant_id, fecha_elaboracion desc);

create table if not exists public.lote_insumos (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  lote_id uuid not null references public.lotes_produccion(id) on delete restrict,
  reception_log_id uuid references public.reception_logs(id) on delete restrict,
  -- Para insumos que no pasaron por la recepción de Delta (por ejemplo, stock anterior).
  insumo_producto text,
  insumo_proveedor text,
  insumo_lote text,
  cantidad text,
  created_at timestamptz not null default now(),
  constraint lote_insumos_origen_chk check (
    reception_log_id is not null or (insumo_producto is not null and length(trim(insumo_producto)) > 0))
);
create index if not exists lote_insumos_lote on public.lote_insumos (lote_id);
create index if not exists lote_insumos_recepcion on public.lote_insumos (reception_log_id);

create table if not exists public.despachos (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  lote_id uuid not null references public.lotes_produccion(id) on delete restrict,
  cliente text not null check (length(trim(cliente)) > 0),
  cliente_contacto text,
  fecha date not null,
  cantidad text,
  remito text,
  creado_por uuid references auth.users(id),
  creado_por_nombre text not null,
  created_at timestamptz not null default now(),
  anulado_at timestamptz,
  anulado_motivo text,
  anulado_por_nombre text
);
create index if not exists despachos_lote on public.despachos (lote_id);
create index if not exists despachos_plant_fecha on public.despachos (plant_id, fecha desc);

-- Insumos y despachos tienen que ser de la misma planta que el lote (y la recepción).
create or replace function public.despachos_check() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.lotes_produccion l
                 where l.id = new.lote_id and l.plant_id = new.plant_id and l.anulado_at is null) then
    raise exception 'El lote no es de esta planta o está anulado';
  end if;
  return new;
end $$;
create or replace function public.lote_insumos_check() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.lotes_produccion l where l.id = new.lote_id and l.plant_id = new.plant_id) then
    raise exception 'El lote no es de esta planta';
  end if;
  if new.reception_log_id is not null
     and not exists (select 1 from public.reception_logs r where r.id = new.reception_log_id and r.plant_id = new.plant_id) then
    raise exception 'La recepción no es de esta planta';
  end if;
  new.created_at := now();
  return new;
end $$;

drop trigger if exists lotes_produccion_guard on public.lotes_produccion;
create trigger lotes_produccion_guard before insert or update or delete on public.lotes_produccion
  for each row execute function public.anulable_guard();
drop trigger if exists despachos_guard on public.despachos;
create trigger despachos_guard before insert or update or delete on public.despachos
  for each row execute function public.anulable_guard();
drop trigger if exists despachos_check on public.despachos;
create trigger despachos_check before insert on public.despachos
  for each row execute function public.despachos_check();
drop trigger if exists lote_insumos_check on public.lote_insumos;
create trigger lote_insumos_check before insert on public.lote_insumos
  for each row execute function public.lote_insumos_check();
drop trigger if exists lote_insumos_immutable on public.lote_insumos;
create trigger lote_insumos_immutable before update or delete on public.lote_insumos
  for each row execute function public.forbid_mutation();

-- 2. Simulacros de retiro -----------------------------------------------------------
create table if not exists public.simulacros_retiro (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  tipo text not null check (tipo in ('simulacro', 'real')),
  criterio jsonb not null,
  resultado jsonb not null,
  lotes int not null default 0,
  clientes int not null default 0,
  duracion_seg int check (duracion_seg is null or duracion_seg >= 0),
  notas text,
  creado_por uuid references auth.users(id),
  creado_por_nombre text not null,
  created_at timestamptz not null default now()
);
create index if not exists simulacros_retiro_plant on public.simulacros_retiro (plant_id, created_at desc);
drop trigger if exists simulacros_retiro_immutable on public.simulacros_retiro;
create trigger simulacros_retiro_immutable before update or delete on public.simulacros_retiro
  for each row execute function public.forbid_mutation();

-- RLS: miembros leen, solo el servidor escribe.
do $$
declare t text;
begin
  foreach t in array array['lotes_produccion', 'lote_insumos', 'despachos', 'simulacros_retiro'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_member_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_plant_member(plant_id))',
                   t || '_member_read', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- 3. Carga sin conexión ---------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['temperature_logs', 'poes_logs', 'reception_logs', 'bpm_logs'] loop
    execute format('alter table public.%I add column if not exists envio_id uuid', t);
    execute format('alter table public.%I add column if not exists hora_telefono timestamptz', t);
    execute format('create unique index if not exists %I on public.%I (envio_id) where envio_id is not null',
                   t || '_envio', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_hora_telefono_chk');
    -- La hora del teléfono no puede ser posterior a la llegada al servidor (5 min de margen).
    execute format('alter table public.%I add constraint %I check (hora_telefono is null or hora_telefono <= recorded_at + interval ''5 minutes'')',
                   t, t || '_hora_telefono_chk');
  end loop;
end $$;
comment on column public.temperature_logs.hora_telefono is
  'Hora del teléfono cuando el registro se guardó sin conexión. recorded_at es la llegada al servidor.';

-- 4. Fotos de evidencia ---------------------------------------------------------------
alter table public.poes_logs
  add column if not exists evidencia_path text,
  add column if not exists evidencia_sha256 text,
  add column if not exists evidencia_media_type text;
alter table public.poes_logs drop constraint if exists poes_logs_evidencia_chk;
alter table public.poes_logs add constraint poes_logs_evidencia_chk
  check ((evidencia_path is null) = (evidencia_sha256 is null));

create table if not exists public.capa_evidencias (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  capa_id uuid not null references public.capas(id) on delete restrict,
  path text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  media_type text not null,
  nota text,
  subida_por uuid references auth.users(id),
  subida_por_nombre text not null,
  created_at timestamptz not null default now()
);
create index if not exists capa_evidencias_capa on public.capa_evidencias (capa_id, created_at);
create or replace function public.capa_evidencias_check() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.capas c where c.id = new.capa_id and c.plant_id = new.plant_id) then
    raise exception 'El desvío no es de esta planta';
  end if;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists capa_evidencias_check on public.capa_evidencias;
create trigger capa_evidencias_check before insert on public.capa_evidencias
  for each row execute function public.capa_evidencias_check();
drop trigger if exists capa_evidencias_immutable on public.capa_evidencias;
create trigger capa_evidencias_immutable before update or delete on public.capa_evidencias
  for each row execute function public.forbid_mutation();
alter table public.capa_evidencias enable row level security;
drop policy if exists capa_evidencias_member_read on public.capa_evidencias;
create policy capa_evidencias_member_read on public.capa_evidencias
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.capa_evidencias from anon;
revoke insert, update, delete on public.capa_evidencias from authenticated;
grant select on public.capa_evidencias to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidencias', 'evidencias', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.lotes_produccion, public.lote_insumos, public.despachos, public.simulacros_retiro,
      public.capa_evidencias to service_role;
  end if;
end $$;
