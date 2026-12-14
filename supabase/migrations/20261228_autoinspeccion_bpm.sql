-- Grapalia · Autoinspección BPM con puntaje (sin IA).
-- Se puede correr más de una vez (idempotente). No depende de 20261224 ni de 20261225.
-- Qué hace:
--   autoinspecciones: cada recorrida de BPM con sus respuestas (cumple, no cumple, no aplica),
--   el puntaje (cumple sobre los que aplican), el semáforo y, si se abrió, la CAPA de los ítems que
--   no cumplen. Lo calcula el servidor. No se edita ni se borra; lo único que se completa después
--   es la CAPA abierta (una sola vez).
-- Aplicar en Supabase (SQL editor). El código funciona sin esta migración: la pantalla avisa que
-- falta aplicarla.

create table if not exists public.autoinspecciones (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  fecha date not null,
  sector text,
  respuestas jsonb not null default '{}'::jsonb,
  puntaje numeric(5, 1) check (puntaje is null or (puntaje >= 0 and puntaje <= 100)),
  cumple int not null default 0 check (cumple >= 0),
  no_cumple int not null default 0 check (no_cumple >= 0),
  no_aplica int not null default 0 check (no_aplica >= 0),
  criticos_no_cumple int not null default 0 check (criticos_no_cumple >= 0),
  semaforo text check (semaforo is null or semaforo in ('verde', 'amarillo', 'rojo')),
  observaciones text,
  capa_id uuid references public.capas(id) on delete set null,
  realizada_por uuid references auth.users(id),
  realizada_por_nombre text not null,
  created_at timestamptz not null default now()
);
create index if not exists autoinspecciones_plant on public.autoinspecciones (plant_id, fecha desc);

-- Inmutable: solo se puede completar capa_id una vez (de vacío a la CAPA abierta) y no se borra.
create or replace function public.autoinspecciones_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las autoinspecciones no se borran';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    if new.capa_id is not null and not exists (
      select 1 from public.capas c where c.id = new.capa_id and c.plant_id = new.plant_id) then
      raise exception 'La CAPA no es de esta planta';
    end if;
    return new;
  end if;
  if old.capa_id is not null
     or (to_jsonb(old) - 'capa_id') is distinct from (to_jsonb(new) - 'capa_id')
     or new.capa_id is null then
    raise exception 'Una autoinspección no se modifica';
  end if;
  if not exists (select 1 from public.capas c where c.id = new.capa_id and c.plant_id = new.plant_id) then
    raise exception 'La CAPA no es de esta planta';
  end if;
  return new;
end $$;

drop trigger if exists autoinspecciones_guard on public.autoinspecciones;
create trigger autoinspecciones_guard before insert or update or delete on public.autoinspecciones
  for each row execute function public.autoinspecciones_guard();

-- RLS: miembros leen, solo el servidor escribe.
alter table public.autoinspecciones enable row level security;
drop policy if exists autoinspecciones_member_read on public.autoinspecciones;
create policy autoinspecciones_member_read on public.autoinspecciones
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.autoinspecciones from anon;
revoke insert, update, delete on public.autoinspecciones from authenticated;
grant select on public.autoinspecciones to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.autoinspecciones to service_role;
  end if;
end $$;
