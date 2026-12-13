-- Delta · Fin de la prueba gratis y comentarios de los usuarios (idempotente).
-- Va después de 20261220_mejoras_continuas.sql.
--   1. plan_eventos acepta origen 'aviso': registro de los correos de fin de prueba (7 y 1 día
--      antes), que evita mandarlos dos veces.
--   2. Tabla comentarios: lo que mandan los usuarios desde el panel o desde la pantalla del
--      operario (problema, idea u otro). Solo agregar; solo la lee el service role (la ve el dueño
--      de Delta en /comentarios).
-- La solo lectura al terminar la prueba no necesita migración: usa plants.plan_estado y prueba_hasta.

-- 1. -----------------------------------------------------------------------------------------
alter table public.plan_eventos drop constraint if exists plan_eventos_origen_check;
alter table public.plan_eventos add constraint plan_eventos_origen_check
  check (origen in ('alta', 'suscripcion', 'mercadopago', 'manual', 'aviso'));
create index if not exists plan_eventos_aviso on public.plan_eventos (plant_id, estado) where origen = 'aviso';

-- 2. -----------------------------------------------------------------------------------------
create table if not exists public.comentarios (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid references public.plants(id),
  user_id uuid,
  autor text,
  email text,
  origen text not null check (origen in ('panel', 'operario')),
  tipo text not null default 'otro' check (tipo in ('problema', 'idea', 'otro')),
  mensaje text not null check (length(trim(mensaje)) between 5 and 4000),
  pagina text,
  created_at timestamptz not null default now()
);
create index if not exists comentarios_time on public.comentarios (created_at desc);
create index if not exists comentarios_plant_time on public.comentarios (plant_id, created_at desc);
alter table public.comentarios enable row level security;
revoke all on public.comentarios from anon, authenticated;
grant all on public.comentarios to service_role;
drop trigger if exists comentarios_immutable on public.comentarios;
create trigger comentarios_immutable before update or delete on public.comentarios
  for each row execute function public.forbid_mutation();
