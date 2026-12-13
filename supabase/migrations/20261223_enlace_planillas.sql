-- Delta · Enlace privado para planillas (Google Sheets / Excel) (2026-12-12).
-- Pedido de Ramiro: que los registros de la planta se sincronicen con Excel o Google Sheets.
-- Cada planta puede tener un enlace privado (uno solo a la vez) que devuelve el CSV de auditoría.
-- Google Sheets lo lee con =IMPORTDATA("...") y Excel con Datos > Desde la web (Power Query).
--   - En la base queda solo el SHA-256 del token; el enlace completo se muestra una vez al generarlo.
--   - Renovar reemplaza el hash (el enlace anterior deja de andar). Desactivar borra la fila.
--   - Límite de pedidos por hora por planta, contado en la misma fila con una función atómica.
--   - Solo el DT o el dueño de la planta leen la fila desde el navegador, y nunca el hash.
--     Escribir y usar el enlace: solo el servidor (service role).
-- Idempotente. Va después de 20261222_ia_clave_propia.sql (usa public.is_plant_admin). El código
-- funciona sin esta migración: sin la tabla, Ajustes avisa que falta preparar la base y el enlace da 404.

create table if not exists public.plant_planilla_links (
  plant_id uuid primary key references public.plants(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  creado_por uuid references auth.users(id) on delete set null,
  creado_por_nombre text not null default '',
  creado_en timestamptz not null default now(),
  ultimo_uso timestamptz,
  ventana_inicio timestamptz not null default now(),
  pedidos_ventana integer not null default 0 check (pedidos_ventana >= 0)
);

-- Usa el enlace: si el token existe y la planta no pasó el límite de la hora, suma el pedido y
-- devuelve la planta con permitido = true. Si pasó el límite, permitido = false (no suma).
-- Sin fila para ese hash, no devuelve nada. La ventana es de una hora desde el primer pedido.
create or replace function public.usar_enlace_planilla(p_token_hash text, p_max integer)
returns table (plant_id uuid, permitido boolean)
language plpgsql security definer set search_path = public as $$
declare
  fila public.plant_planilla_links%rowtype;
begin
  select * into fila from public.plant_planilla_links l where l.token_hash = p_token_hash for update;
  if not found then
    return;
  end if;
  if fila.ventana_inicio <= now() - interval '1 hour' then
    update public.plant_planilla_links l
      set ventana_inicio = now(), pedidos_ventana = 1, ultimo_uso = now()
      where l.plant_id = fila.plant_id;
    return query select fila.plant_id, true;
  elsif fila.pedidos_ventana < p_max then
    update public.plant_planilla_links l
      set pedidos_ventana = l.pedidos_ventana + 1, ultimo_uso = now()
      where l.plant_id = fila.plant_id;
    return query select fila.plant_id, true;
  else
    return query select fila.plant_id, false;
  end if;
end;
$$;
revoke all on function public.usar_enlace_planilla(text, integer) from public, anon, authenticated;

alter table public.plant_planilla_links enable row level security;
drop policy if exists plant_planilla_links_admin_read on public.plant_planilla_links;
create policy plant_planilla_links_admin_read on public.plant_planilla_links
  for select to authenticated using (public.is_plant_admin(plant_id));

revoke all on public.plant_planilla_links from anon, authenticated;
-- Sin token_hash ni creado_por: el navegador nunca recibe el hash.
grant select (plant_id, creado_por_nombre, creado_en, ultimo_uso)
  on public.plant_planilla_links to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.plant_planilla_links to service_role;
    grant execute on function public.usar_enlace_planilla(text, integer) to service_role;
  end if;
end $$;
