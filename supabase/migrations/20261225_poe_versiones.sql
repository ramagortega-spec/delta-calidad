-- Delta · Procedimientos (POE) con versión y QR de vigencia (2026-12-13)
--
-- Los POE siguen impresos en planta. Delta guarda cada versión publicada (PDF o foto) con su
-- SHA-256, quién la publicó, desde cuándo rige y por qué cambió. Al publicar una versión nueva,
-- la anterior queda "reemplazada" en el mismo momento. La carátula impresa lleva un QR a una página
-- pública que dice si esa versión es la vigente, sin mostrar el contenido del procedimiento.
--
-- 1. Tabla poe_documentos: solo agregar; lo único que cambia, una sola vez, es cuándo y por qué
--    deja de regir (reemplazo por otra versión o baja).
-- 2. Función publicar_poe: numera la versión y reemplaza la anterior en una sola transacción.
-- 3. Bucket privado "poe" para los archivos.
--
-- Aplicar en Supabase (SQL editor) ANTES de desplegar. Es idempotente.

create extension if not exists pgcrypto;

create table if not exists public.poe_documentos (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  codigo text not null check (codigo ~ '^[A-Z0-9][A-Z0-9._-]{0,29}$'),
  titulo text not null check (length(trim(titulo)) between 3 and 200),
  version integer not null check (version > 0),
  vigente_desde date not null,
  motivo text check (motivo is null or length(motivo) <= 500),
  path text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  media_type text not null,
  bytes integer not null check (bytes > 0),
  -- Para el QR de la carátula: no se adivina y no expone el id.
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  publicado_por uuid references auth.users(id),
  publicado_por_nombre text not null check (length(trim(publicado_por_nombre)) > 0),
  created_at timestamptz not null default now(),
  -- Deja de regir (una sola vez): por una versión nueva o por baja.
  reemplazado_at timestamptz,
  -- Diferida: la versión vieja apunta a la nueva antes de que la nueva exista (misma transacción).
  reemplazado_por uuid references public.poe_documentos(id) deferrable initially deferred,
  baja_motivo text,
  baja_por_nombre text,
  constraint poe_documentos_version_unica unique (plant_id, codigo, version),
  constraint poe_documentos_motivo check (version = 1 or length(trim(coalesce(motivo, ''))) > 0)
);
create index if not exists poe_documentos_planta on public.poe_documentos (plant_id, codigo, version desc);
-- Un solo vigente por código y planta.
create unique index if not exists poe_documentos_un_vigente
  on public.poe_documentos (plant_id, codigo) where reemplazado_at is null;

create or replace function public.poe_documentos_guard() returns trigger language plpgsql as $$
declare
  o jsonb;
  n jsonb;
begin
  if tg_op = 'DELETE' then
    raise exception 'Las versiones de un POE no se borran: dale de baja con un motivo';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.reemplazado_at := null;
    new.reemplazado_por := null;
    new.baja_motivo := null;
    new.baja_por_nombre := null;
    return new;
  end if;
  if old.reemplazado_at is not null then
    raise exception 'Esta versión del POE ya no está vigente';
  end if;
  o := to_jsonb(old) - 'reemplazado_at' - 'reemplazado_por' - 'baja_motivo' - 'baja_por_nombre';
  n := to_jsonb(new) - 'reemplazado_at' - 'reemplazado_por' - 'baja_motivo' - 'baja_por_nombre';
  if o is distinct from n then
    raise exception 'Una versión publicada de un POE no se modifica: publicá una versión nueva';
  end if;
  if new.reemplazado_por is null
     and (length(trim(coalesce(new.baja_motivo, ''))) = 0 or new.baja_por_nombre is null) then
    raise exception 'Para dar de baja un POE hace falta el motivo y quién lo da de baja';
  end if;
  if new.reemplazado_por is not null and (new.baja_motivo is not null or new.baja_por_nombre is not null) then
    raise exception 'Un POE reemplazado no lleva motivo de baja';
  end if;
  new.reemplazado_at := now();
  return new;
end $$;
drop trigger if exists poe_documentos_guard on public.poe_documentos;
create trigger poe_documentos_guard before insert or update or delete on public.poe_documentos
  for each row execute function public.poe_documentos_guard();

-- Publica una versión: la numera (la siguiente del código) y reemplaza la vigente, si hay.
-- Solo la llama el servidor (service role) después de subir el archivo.
create or replace function public.publicar_poe(
  p_plant_id uuid,
  p_codigo text,
  p_titulo text,
  p_vigente_desde date,
  p_motivo text,
  p_path text,
  p_sha256 text,
  p_media_type text,
  p_bytes integer,
  p_publicado_por uuid,
  p_publicado_por_nombre text
) returns public.poe_documentos
language plpgsql security definer set search_path = public as $$
declare
  v_codigo text := upper(trim(p_codigo));
  v_id uuid := gen_random_uuid();
  v_version integer;
  v_nueva public.poe_documentos;
begin
  -- Serializa publicaciones del mismo código en la misma planta.
  perform pg_advisory_xact_lock(hashtextextended(p_plant_id::text || ':' || v_codigo, 0));
  select coalesce(max(version), 0) + 1 into v_version from poe_documentos
    where plant_id = p_plant_id and codigo = v_codigo;
  -- Primero deja de regir la vigente (solo puede haber una por código), después entra la nueva.
  update poe_documentos set reemplazado_por = v_id
    where plant_id = p_plant_id and codigo = v_codigo and reemplazado_at is null;
  insert into poe_documentos (
    id, plant_id, codigo, titulo, version, vigente_desde, motivo, path, sha256, media_type, bytes,
    publicado_por, publicado_por_nombre
  ) values (
    v_id, p_plant_id, v_codigo, trim(p_titulo), v_version, p_vigente_desde,
    nullif(trim(coalesce(p_motivo, '')), ''), p_path, p_sha256, p_media_type, p_bytes,
    p_publicado_por, p_publicado_por_nombre
  ) returning * into v_nueva;
  return v_nueva;
end $$;
revoke all on function public.publicar_poe(uuid, text, text, date, text, text, text, text, integer, uuid, text)
  from public, anon, authenticated;

alter table public.poe_documentos enable row level security;
drop policy if exists poe_documentos_member_read on public.poe_documentos;
create policy poe_documentos_member_read on public.poe_documentos
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.poe_documentos from anon;
revoke insert, update, delete on public.poe_documentos from authenticated;
grant select on public.poe_documentos to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.poe_documentos to service_role;
    grant execute on function public.publicar_poe(uuid, text, text, date, text, text, text, text, integer, uuid, text)
      to service_role;
  end if;
end $$;

-- Sin políticas sobre storage.objects para este bucket: solo service role sube y lee.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('poe', 'poe', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
