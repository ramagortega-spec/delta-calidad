-- Delta · Login del DT y aislamiento por planta
-- Requiere haber aplicado antes 20261210_seguridad_carga.sql (columnas de enmiendas y operarios).
-- Qué hace:
--   1. Tabla plant_members: qué usuario (Supabase Auth) ve qué planta y con qué rol.
--      Un DT puede ser miembro de varias plantas.
--   2. Lectura de plantas, puntos de control, registros y CAPAs SOLO para miembros de esa planta.
--      La clave pública (anon) deja de leer cualquier dato.
--   3. Nadie escribe plantas ni puntos de control desde el navegador (solo service role / SQL editor).
--   4. Enmiendas: guarda qué usuario del panel firmó cada enmienda.
--   5. Función add_plant_member para dar acceso desde el SQL editor.
-- Aplicar en Supabase (SQL editor o `supabase db push`) ANTES de desplegar el código nuevo.

-- 1. Miembros por planta ----------------------------------------------------
create table if not exists public.plant_members (
  plant_id uuid not null references public.plants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'dt' check (role in ('dt', 'dueno', 'lectura')),
  display_name text,
  created_at timestamptz not null default now(),
  primary key (plant_id, user_id)
);
create index if not exists plant_members_user on public.plant_members (user_id);
alter table public.plant_members enable row level security;

drop policy if exists plant_members_own_read on public.plant_members;
create policy plant_members_own_read on public.plant_members
  for select to authenticated using (user_id = auth.uid());
revoke all on public.plant_members from anon;
revoke insert, update, delete on public.plant_members from authenticated;
grant select on public.plant_members to authenticated;

-- security definer para que las políticas no dependan del RLS de plant_members.
create or replace function public.is_plant_member(p_plant_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from plant_members where plant_id = p_plant_id and user_id = auth.uid()
  );
$$;
revoke all on function public.is_plant_member(uuid) from public, anon;
grant execute on function public.is_plant_member(uuid) to authenticated;

-- 2 y 3. Políticas: se borran TODAS las existentes (incluidas las abiertas del MVP) -----
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public'
             and tablename in ('plants', 'checkpoints', 'temperature_logs', 'poes_logs', 'capas')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

alter table public.plants enable row level security;
alter table public.checkpoints enable row level security;
alter table public.temperature_logs enable row level security;
alter table public.poes_logs enable row level security;
alter table public.capas enable row level security;

create policy plants_member_read on public.plants
  for select to authenticated using (public.is_plant_member(id));
create policy checkpoints_member_read on public.checkpoints
  for select to authenticated using (public.is_plant_member(plant_id));
create policy temperature_logs_member_read on public.temperature_logs
  for select to authenticated using (public.is_plant_member(plant_id));
create policy poes_logs_member_read on public.poes_logs
  for select to authenticated using (public.is_plant_member(plant_id));
create policy capas_member_read on public.capas
  for select to authenticated using (public.is_plant_member(plant_id));

revoke all on public.plants, public.checkpoints, public.temperature_logs, public.poes_logs, public.capas from anon;
revoke insert, update, delete on public.plants, public.checkpoints, public.temperature_logs, public.poes_logs, public.capas from authenticated;
grant select on public.plants, public.checkpoints, public.temperature_logs, public.poes_logs, public.capas to authenticated;

-- 4. Autor de cada enmienda (usuario del panel) ------------------------------
alter table public.temperature_logs
  add column if not exists amended_by uuid references auth.users(id);
alter table public.poes_logs
  add column if not exists amended_by uuid references auth.users(id);
create index if not exists temperature_logs_amends on public.temperature_logs (amends_id) where amends_id is not null;
create index if not exists poes_logs_amends on public.poes_logs (amends_id) where amends_id is not null;

-- Una enmienda solo puede apuntar a un registro original de la misma planta y punto de control.
create or replace function public.check_amendment() returns trigger
language plpgsql set search_path = public as $$
declare v_plant uuid; v_cp uuid; v_parent uuid;
begin
  if new.amends_id is null then return new; end if;
  execute format('select plant_id, checkpoint_id, amends_id from public.%I where id = $1', tg_table_name)
    into v_plant, v_cp, v_parent using new.amends_id;
  if v_plant is null then raise exception 'El registro a enmendar no existe'; end if;
  if v_parent is not null then raise exception 'Enmendá el registro original, no otra enmienda'; end if;
  if v_plant <> new.plant_id or v_cp <> new.checkpoint_id then
    raise exception 'La enmienda debe ser de la misma planta y punto de control';
  end if;
  return new;
end $$;

drop trigger if exists temperature_logs_check_amendment on public.temperature_logs;
create trigger temperature_logs_check_amendment before insert on public.temperature_logs
  for each row execute function public.check_amendment();
drop trigger if exists poes_logs_check_amendment on public.poes_logs;
create trigger poes_logs_check_amendment before insert on public.poes_logs
  for each row execute function public.check_amendment();

-- 5. Alta de acceso ---------------------------------------------------------
-- Primero crear el usuario en Authentication > Users > Add user (email + contraseña, auto confirm).
-- Uso: select public.add_plant_member('slug-planta', 'dt@ejemplo.com', 'dt', 'Lic. Ana Gómez');
-- Roles: 'dt' y 'dueno' pueden cambiar CAPAs y cargar enmiendas; 'lectura' solo mira y exporta.
create or replace function public.add_plant_member(
  p_plant_slug text, p_email text, p_role text default 'dt', p_display_name text default null)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_plant uuid; v_user uuid;
begin
  select id into v_plant from public.plants where slug = p_plant_slug;
  if v_plant is null then raise exception 'Planta % no encontrada', p_plant_slug; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'No existe el usuario %: crealo primero en Authentication', p_email; end if;
  insert into public.plant_members (plant_id, user_id, role, display_name)
  values (v_plant, v_user, p_role, nullif(trim(p_display_name), ''))
  on conflict (plant_id, user_id) do update
    set role = excluded.role, display_name = coalesce(excluded.display_name, plant_members.display_name);
end $$;

create or replace function public.remove_plant_member(p_plant_slug text, p_email text)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  delete from public.plant_members m
   using public.plants p, auth.users u
   where m.plant_id = p.id and m.user_id = u.id
     and p.slug = p_plant_slug and lower(u.email) = lower(trim(p_email));
end $$;

revoke all on function public.add_plant_member(text, text, text, text) from public, anon, authenticated;
revoke all on function public.remove_plant_member(text, text) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.add_plant_member(text, text, text, text) to service_role;
    grant execute on function public.remove_plant_member(text, text) to service_role;
  end if;
end $$;
