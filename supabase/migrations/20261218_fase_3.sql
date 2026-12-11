-- Delta · Fase 3: portal de proveedores, sensores de temperatura y lectura de COAs con IA.
-- Requiere 20261217_fase_2.sql. Idempotente.
-- Qué hace:
--   1. proveedor_links: un enlace por proveedor para que suba el COA antes de la entrega.
--      Se guarda solo el SHA-256 del token; solo se puede revocar.
--   2. coas_previos: COAs que subió el proveedor (archivo en el bucket "coas" con su SHA-256).
--      No se editan ni se borran. Cada uno se usa en una sola recepción (reception_logs.coa_previo_id).
--   3. sensores: un token por sensor o data logger, atado a un punto de control de temperatura.
--      Sus lecturas van a temperature_logs con origin 'sensor' y sensor_id.
--   4. coa_lecturas_ia: cada lectura de COA con IA (para limitar el costo por planta).

-- 1. Links para proveedores ----------------------------------------------------
create table if not exists public.proveedor_links (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  proveedor text not null check (length(trim(proveedor)) > 0),
  contacto text,
  token_hash text not null unique,
  created_by uuid references auth.users(id),
  created_by_name text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint proveedor_links_expiry_chk check (expires_at > created_at and expires_at <= created_at + interval '366 days')
);
create index if not exists proveedor_links_plant on public.proveedor_links (plant_id, created_at desc);

create or replace function public.solo_revocar_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'No se borra: revocalo';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.revoked_at := null;
    return new;
  end if;
  if (to_jsonb(new) - 'revoked_at') is distinct from (to_jsonb(old) - 'revoked_at') then
    raise exception 'Solo se puede revocar';
  end if;
  if old.revoked_at is not null then
    raise exception 'Ya estaba revocado';
  end if;
  if new.revoked_at is null then
    raise exception 'Solo se puede revocar';
  end if;
  new.revoked_at := now();
  return new;
end $$;
drop trigger if exists proveedor_links_guard on public.proveedor_links;
create trigger proveedor_links_guard before insert or update or delete on public.proveedor_links
  for each row execute function public.solo_revocar_guard();

-- 2. COAs enviados por el proveedor --------------------------------------------
create table if not exists public.coas_previos (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  link_id uuid not null references public.proveedor_links(id) on delete restrict,
  proveedor text not null,
  producto text not null check (length(trim(producto)) > 0),
  lote text,
  vencimiento date,
  fecha_entrega date,
  -- [{ "name": "Humedad", "unit": "%", "value": 13.2 }] tal como los declara el proveedor.
  valores jsonb not null default '[]'::jsonb check (jsonb_typeof(valores) = 'array'),
  notas text,
  path text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  media_type text not null,
  created_at timestamptz not null default now()
);
create index if not exists coas_previos_plant on public.coas_previos (plant_id, created_at desc);
create or replace function public.coas_previos_check() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.proveedor_links l where l.id = new.link_id and l.plant_id = new.plant_id) then
    raise exception 'El link no es de esta planta';
  end if;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists coas_previos_check_trg on public.coas_previos;
create trigger coas_previos_check_trg before insert on public.coas_previos
  for each row execute function public.coas_previos_check();
drop trigger if exists coas_previos_immutable on public.coas_previos;
create trigger coas_previos_immutable before update or delete on public.coas_previos
  for each row execute function public.forbid_mutation();

-- La recepción indica qué COA previo usó; cada uno se usa una sola vez.
alter table public.reception_logs add column if not exists coa_previo_id uuid references public.coas_previos(id);
create unique index if not exists reception_logs_coa_previo_unico on public.reception_logs (coa_previo_id)
  where coa_previo_id is not null;
create or replace function public.reception_coa_previo_check() returns trigger language plpgsql as $$
begin
  if new.coa_previo_id is not null and not exists (
    select 1 from public.coas_previos c
     where c.id = new.coa_previo_id and c.plant_id = new.plant_id and c.path = new.coa_path and c.sha256 = new.coa_sha256
  ) then
    raise exception 'El COA del proveedor no corresponde a esta recepción';
  end if;
  return new;
end $$;
drop trigger if exists reception_coa_previo_check_trg on public.reception_logs;
create trigger reception_coa_previo_check_trg before insert on public.reception_logs
  for each row execute function public.reception_coa_previo_check();

-- 3. Sensores y data loggers ---------------------------------------------------
create table if not exists public.sensores (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  checkpoint_id uuid not null references public.checkpoints(id) on delete restrict,
  nombre text not null check (length(trim(nombre)) > 0),
  token_hash text not null unique,
  created_by uuid references auth.users(id),
  created_by_name text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists sensores_plant on public.sensores (plant_id);
create or replace function public.sensores_check() returns trigger language plpgsql as $$
begin
  if not exists (
    select 1 from public.checkpoints c
     where c.id = new.checkpoint_id and c.plant_id = new.plant_id and c.control_type = 'temperature'
  ) then
    raise exception 'El punto de control no es de temperatura o no es de esta planta';
  end if;
  return new;
end $$;
drop trigger if exists sensores_check_trg on public.sensores;
create trigger sensores_check_trg before insert on public.sensores
  for each row execute function public.sensores_check();
drop trigger if exists sensores_guard on public.sensores;
create trigger sensores_guard before insert or update or delete on public.sensores
  for each row execute function public.solo_revocar_guard();

alter table public.temperature_logs add column if not exists sensor_id uuid references public.sensores(id);
create index if not exists temperature_logs_sensor on public.temperature_logs (sensor_id, recorded_at desc)
  where sensor_id is not null;
alter table public.temperature_logs drop constraint if exists temperature_logs_origin_chk;
alter table public.temperature_logs add constraint temperature_logs_origin_chk
  check (origin in ('qr', 'foto', 'sensor')
         and (origin <> 'foto' or (photo_import_id is not null and paper_recorded_at is not null))
         and ((origin = 'sensor') = (sensor_id is not null)));
alter table public.capas drop constraint if exists capas_origin_chk;
alter table public.capas add constraint capas_origin_chk
  check (origin in ('qr', 'foto', 'sensor') and (origin <> 'foto' or photo_import_id is not null));

-- 4. Lecturas de COA con IA (control de costo) -----------------------------------
create table if not exists public.coa_lecturas_ia (
  id bigserial primary key,
  plant_id uuid not null references public.plants(id) on delete restrict,
  origen text not null check (origen in ('operario', 'proveedor')),
  modelo text,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists coa_lecturas_ia_plant on public.coa_lecturas_ia (plant_id, created_at desc);

-- RLS: los miembros leen; solo el servidor escribe. -----------------------------
do $$
declare t text;
begin
  foreach t in array array['proveedor_links', 'coas_previos', 'sensores', 'coa_lecturas_ia'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_member_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_plant_member(plant_id))',
                   t || '_member_read', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.proveedor_links, public.coas_previos, public.sensores, public.coa_lecturas_ia to service_role;
    grant usage, select on sequence public.coa_lecturas_ia_id_seq to service_role;
  end if;
end $$;
