-- Grapalia · Plan HACCP liviano (sin IA).
-- Se puede correr más de una vez (idempotente). No depende de 20261224 ni de 20261225.
-- Qué hace:
--   1. haccp_peligros: el análisis de peligros por etapa (biológico, químico, físico, alérgeno),
--      con severidad y probabilidad, las respuestas al árbol de decisión del Codex y, si es PCC,
--      su límite crítico, el punto de control con QR que lo monitorea, la acción correctiva y la
--      verificación. Es un plan en borrador: se edita; no se borra (se quita con activo = false).
--   2. haccp_versiones: cada aprobación del plan queda como una copia fija con su SHA-256 y quién
--      la aprobó. Inmutable.
--   Un desvío en un punto de control vinculado a un PCC ya abre la CAPA (lo hace la carga); el
--   código la marca como crítica y con el código del PCC.
-- Aplicar en Supabase (SQL editor). El código funciona sin esta migración: la pantalla HACCP avisa
-- que falta aplicarla.

create table if not exists public.haccp_peligros (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  producto text not null default '',
  etapa text not null check (length(trim(etapa)) > 0),
  orden int not null default 0,
  tipo text not null check (tipo in ('biologico', 'quimico', 'fisico', 'alergeno')),
  peligro text not null check (length(trim(peligro)) > 0),
  severidad smallint not null check (severidad between 1 and 3),
  probabilidad smallint not null check (probabilidad between 1 and 3),
  medida_control text,
  -- Árbol de decisión del Codex: null = sin responder o no aplica.
  p1 boolean,
  p2 boolean,
  p3 boolean,
  p4 boolean,
  es_pcc boolean not null default false,
  pcc_codigo text,
  limite_critico text,
  checkpoint_id uuid references public.checkpoints(id) on delete set null,
  monitoreo text,
  accion_correctiva text,
  verificacion text,
  activo boolean not null default true,
  actualizado_por uuid references auth.users(id),
  actualizado_por_nombre text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists haccp_peligros_plant on public.haccp_peligros (plant_id, orden);
create index if not exists haccp_peligros_checkpoint on public.haccp_peligros (checkpoint_id) where es_pcc and activo;

-- El punto de control tiene que ser de la misma planta; no se borra; fechas del servidor.
create or replace function public.haccp_peligros_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Los peligros del plan HACCP no se borran: quitalos del plan';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.plant_id := old.plant_id;
    new.created_at := old.created_at;
  end if;
  if new.checkpoint_id is not null
     and not exists (select 1 from public.checkpoints c where c.id = new.checkpoint_id and c.plant_id = new.plant_id) then
    raise exception 'El punto de control no es de esta planta';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists haccp_peligros_guard on public.haccp_peligros;
create trigger haccp_peligros_guard before insert or update or delete on public.haccp_peligros
  for each row execute function public.haccp_peligros_guard();

create table if not exists public.haccp_versiones (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  version int not null check (version > 0),
  contenido jsonb not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  peligros int not null default 0,
  pcc int not null default 0,
  notas text,
  aprobado_por uuid references auth.users(id),
  aprobado_por_nombre text not null,
  created_at timestamptz not null default now(),
  unique (plant_id, version)
);
create or replace function public.haccp_versiones_check() returns trigger language plpgsql as $$
begin
  new.created_at := now();
  return new;
end $$;
drop trigger if exists haccp_versiones_check on public.haccp_versiones;
create trigger haccp_versiones_check before insert on public.haccp_versiones
  for each row execute function public.haccp_versiones_check();
drop trigger if exists haccp_versiones_immutable on public.haccp_versiones;
create trigger haccp_versiones_immutable before update or delete on public.haccp_versiones
  for each row execute function public.forbid_mutation();

-- RLS: miembros leen, solo el servidor escribe.
do $$
declare t text;
begin
  foreach t in array array['haccp_peligros', 'haccp_versiones'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_member_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_plant_member(plant_id))',
                   t || '_member_read', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.haccp_peligros, public.haccp_versiones to service_role;
  end if;
end $$;
