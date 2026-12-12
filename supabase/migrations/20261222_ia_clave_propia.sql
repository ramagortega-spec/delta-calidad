-- Delta · IA opcional con la clave de API de cada planta (2026-12-12).
-- Decisión de Ramiro: Delta no paga la IA. La planta que quiera leer COAs o planillas por foto con IA
-- carga su propia clave de Anthropic en Ajustes y Anthropic le cobra a ella.
--   - La clave se guarda cifrada por el servidor (AES-256-GCM con IA_CLAVES_SECRETO, atada a la planta).
--   - Solo el DT o el dueño de la planta pueden leer la fila desde el navegador, y nunca la columna
--     cifrada: esa la lee solo el servidor (service role).
--   - Escribir: solo el servidor, después de comprobar el rol en la ruta /api/configuracion/ia.
-- Idempotente. Va después de 20261221_fin_prueba_y_comentarios.sql. El código funciona sin esta
-- migración: sin la tabla, la IA queda apagada en todas las plantas.

create table if not exists public.plant_ia (
  plant_id uuid primary key references public.plants(id) on delete cascade,
  proveedor text not null default 'anthropic' check (proveedor in ('anthropic')),
  clave_cifrada text not null check (clave_cifrada like 'v1.%'),
  ultimos text not null check (char_length(ultimos) between 1 and 8),
  coa_habilitada boolean not null default false,
  foto_habilitada boolean not null default false,
  actualizado_por uuid references auth.users(id) on delete set null,
  actualizado_en timestamptz not null default now()
);

-- DT o dueño de la planta. security definer para no depender del RLS de plant_members.
create or replace function public.is_plant_admin(p_plant_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from plant_members
    where plant_id = p_plant_id and user_id = auth.uid() and role in ('dt', 'dueno')
  );
$$;
revoke all on function public.is_plant_admin(uuid) from public, anon;
grant execute on function public.is_plant_admin(uuid) to authenticated;

alter table public.plant_ia enable row level security;
drop policy if exists plant_ia_admin_read on public.plant_ia;
create policy plant_ia_admin_read on public.plant_ia
  for select to authenticated using (public.is_plant_admin(plant_id));

revoke all on public.plant_ia from anon, authenticated;
-- Sin clave_cifrada ni actualizado_por: el navegador nunca recibe la clave.
grant select (plant_id, proveedor, ultimos, coa_habilitada, foto_habilitada, actualizado_en)
  on public.plant_ia to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.plant_ia to service_role;
  end if;
end $$;
