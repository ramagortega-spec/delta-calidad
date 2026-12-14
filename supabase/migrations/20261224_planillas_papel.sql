-- Delta · Planillas en papel archivadas por foto, sin IA (2026-12-13)
--
-- La planilla en papel sigue en el puesto. Al completarla (o al cerrar la semana), el operario
-- le saca una foto desde el QR del punto con su PIN, o el DT la sube desde el panel. Delta la
-- guarda con su SHA-256, el punto de control y el período que cubre. No se lee con IA ni se
-- transcribe: queda archivada y entra en la carpeta de inspección.
--
-- 1. Tabla planillas_papel: solo agregar; se puede anular una vez con motivo (anulable_guard).
-- 2. Las fotos van al bucket privado "planillas" (ya existe desde 20261211_carga_foto.sql).
--
-- Aplicar en Supabase (SQL editor) ANTES de desplegar. Es idempotente.
-- Requiere 20261217_fase_2.sql (anulable_guard).

create table if not exists public.planillas_papel (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  checkpoint_id uuid not null references public.checkpoints(id) on delete restrict,
  periodo_desde date not null,
  periodo_hasta date not null,
  path text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  media_type text not null,
  bytes integer not null check (bytes > 0),
  nota text check (nota is null or length(nota) <= 300),
  origen text not null check (origen in ('qr', 'panel')),
  operator_id uuid references public.operators(id),
  operator_name text,
  subida_por uuid references auth.users(id),
  subida_por_nombre text not null check (length(trim(subida_por_nombre)) > 0),
  created_at timestamptz not null default now(),
  anulado_at timestamptz,
  anulado_motivo text,
  anulado_por_nombre text,
  constraint planillas_papel_periodo check (periodo_hasta >= periodo_desde and periodo_hasta - periodo_desde <= 31),
  constraint planillas_papel_firma check (
    (origen = 'qr' and operator_id is not null) or (origen = 'panel' and subida_por is not null)
  )
);
create index if not exists planillas_papel_planta_periodo on public.planillas_papel (plant_id, periodo_desde, periodo_hasta);
create index if not exists planillas_papel_punto on public.planillas_papel (checkpoint_id, periodo_desde);

-- El punto de control y el operario tienen que ser de la misma planta.
create or replace function public.planillas_papel_check() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.checkpoints c where c.id = new.checkpoint_id and c.plant_id = new.plant_id) then
    raise exception 'El punto de control no es de esta planta';
  end if;
  if new.operator_id is not null
     and not exists (select 1 from public.operators o where o.id = new.operator_id and o.plant_id = new.plant_id) then
    raise exception 'El operario no es de esta planta';
  end if;
  return new;
end $$;
drop trigger if exists planillas_papel_check on public.planillas_papel;
create trigger planillas_papel_check before insert on public.planillas_papel
  for each row execute function public.planillas_papel_check();

-- No se edita ni se borra: solo se anula una vez, con motivo y quién anula.
drop trigger if exists planillas_papel_anulable on public.planillas_papel;
create trigger planillas_papel_anulable before insert or update or delete on public.planillas_papel
  for each row execute function public.anulable_guard();

alter table public.planillas_papel enable row level security;
drop policy if exists planillas_papel_member_read on public.planillas_papel;
create policy planillas_papel_member_read on public.planillas_papel
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.planillas_papel from anon;
revoke insert, update, delete on public.planillas_papel from authenticated;
grant select on public.planillas_papel to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.planillas_papel to service_role;
  end if;
end $$;
