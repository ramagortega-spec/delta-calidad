-- Grapalia · Saldo y vencimiento por lote (sin IA, sin stock general).
-- Se puede correr más de una vez (idempotente). Necesita 20261217_fase_2.sql (lotes y despachos).
-- Qué hace:
--   lote_bajas: lo que sale de un lote sin despacharse (descarte, merma) o el cierre de un lote que
--   ya no tiene nada, para un lote producido o para un insumo recibido. Con lo producido, lo
--   despachado y lo usado en producción, la app calcula el saldo de cada lote y avisa los que
--   vencen con saldo. No es un stock de compras ni de ventas: es el saldo de cada lote para
--   saber qué queda en la planta y qué tirar o retirar.
--   No se borra: se anula con motivo, como los lotes y los despachos.
-- Aplicar en Supabase (SQL editor). El código funciona sin esta migración: el saldo se calcula
-- igual con lo producido, despachado y usado, y solo falta poder cargar bajas.

create table if not exists public.lote_bajas (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  lote_id uuid references public.lotes_produccion(id) on delete restrict,
  reception_log_id uuid references public.reception_logs(id) on delete restrict,
  tipo text not null check (tipo in ('descarte', 'merma', 'cierre')),
  cantidad text,
  motivo text not null check (length(trim(motivo)) > 0),
  fecha date not null,
  creado_por uuid references auth.users(id),
  creado_por_nombre text not null,
  created_at timestamptz not null default now(),
  anulado_at timestamptz,
  anulado_motivo text,
  anulado_por_nombre text,
  constraint lote_bajas_origen_chk check ((lote_id is null) <> (reception_log_id is null)),
  constraint lote_bajas_cantidad_chk check (tipo = 'cierre' or coalesce(trim(cantidad), '') <> '')
);
create index if not exists lote_bajas_plant on public.lote_bajas (plant_id, created_at desc);
create index if not exists lote_bajas_lote on public.lote_bajas (lote_id) where lote_id is not null;
create index if not exists lote_bajas_recepcion on public.lote_bajas (reception_log_id) where reception_log_id is not null;

-- El lote o la recepción tienen que ser de la misma planta (y el lote no estar anulado).
create or replace function public.lote_bajas_check() returns trigger language plpgsql as $$
begin
  if new.lote_id is not null and not exists (
    select 1 from public.lotes_produccion l
    where l.id = new.lote_id and l.plant_id = new.plant_id and l.anulado_at is null) then
    raise exception 'El lote no es de esta planta o está anulado';
  end if;
  if new.reception_log_id is not null and not exists (
    select 1 from public.reception_logs r
    where r.id = new.reception_log_id and r.plant_id = new.plant_id) then
    raise exception 'La recepción no es de esta planta';
  end if;
  return new;
end $$;

drop trigger if exists lote_bajas_check on public.lote_bajas;
create trigger lote_bajas_check before insert on public.lote_bajas
  for each row execute function public.lote_bajas_check();
drop trigger if exists lote_bajas_guard on public.lote_bajas;
create trigger lote_bajas_guard before insert or update or delete on public.lote_bajas
  for each row execute function public.anulable_guard();

-- RLS: miembros leen, solo el servidor escribe.
alter table public.lote_bajas enable row level security;
drop policy if exists lote_bajas_member_read on public.lote_bajas;
create policy lote_bajas_member_read on public.lote_bajas
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.lote_bajas from anon;
revoke insert, update, delete on public.lote_bajas from authenticated;
grant select on public.lote_bajas to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.lote_bajas to service_role;
  end if;
end $$;
