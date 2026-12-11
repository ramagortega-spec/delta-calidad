-- Avisos por correo y por WhatsApp (desvíos nuevos y recordatorio diario de lo que falta cargar).
-- Aplicar después de 20261213_coa.sql. Idempotente.
-- Se puede aplicar con los avisos apagados (AVISOS_CORREO_HABILITADOS y
-- AVISOS_WHATSAPP_HABILITADOS sin definir): sin esas variables la aplicación no encola ni envía nada.

-- 1. Destinatarios por planta ------------------------------------------------
-- Quién recibe los avisos: el DT, el dueño o el encargado. Se editan desde Ajustes.
-- Cada destinatario tiene correo, WhatsApp o los dos; recibe por cada canal que esté encendido.
create table if not exists public.avisos_destinatarios (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  name text not null check (length(trim(name)) > 0),
  email text check (email is null or (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  -- Número en formato internacional, solo dígitos (Argentina: 549 + área sin 0 + número sin 15).
  phone text check (phone is null or phone ~ '^[1-9][0-9]{9,14}$'),
  desvios boolean not null default true,
  -- Severidad mínima del desvío que dispara el aviso.
  severidad_minima text not null default 'baja'
    check (severidad_minima in ('baja', 'media', 'alta', 'critica')),
  recordatorio boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  constraint avisos_destinatarios_contacto check (email is not null or phone is not null)
);
create unique index if not exists avisos_destinatarios_plant_email
  on public.avisos_destinatarios (plant_id, lower(email)) where active and email is not null;
create unique index if not exists avisos_destinatarios_plant_phone
  on public.avisos_destinatarios (plant_id, phone) where active and phone is not null;
alter table public.avisos_destinatarios enable row level security;

drop policy if exists avisos_destinatarios_member_read on public.avisos_destinatarios;
create policy avisos_destinatarios_member_read on public.avisos_destinatarios
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.avisos_destinatarios from anon;
revoke insert, update, delete on public.avisos_destinatarios from authenticated;
grant select on public.avisos_destinatarios to authenticated;

-- 2. Avisos encolados y enviados ---------------------------------------------
-- Cada fila es un mensaje a un destinatario por un canal. La clave única evita mandar dos
-- veces el mismo aviso (mismo desvío o mismo día de recordatorio) a la misma persona por el
-- mismo canal.
create table if not exists public.avisos_enviados (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  destinatario_id uuid not null references public.avisos_destinatarios(id) on delete restrict,
  canal text not null check (canal in ('correo', 'whatsapp')),
  kind text not null check (kind in ('desvio', 'recordatorio')),
  -- id de la CAPA (desvío) o fecha YYYY-MM-DD (recordatorio).
  ref text not null,
  -- Correo o número al que se mandó, tal como estaba al encolar.
  destino text not null,
  -- Plantilla de WhatsApp; en correo, el tipo de aviso.
  template text not null,
  params jsonb not null default '[]'::jsonb,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'enviado', 'error', 'omitido')),
  attempts int not null default 0,
  -- id que devuelve Resend o Meta.
  proveedor_id text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create unique index if not exists avisos_enviados_unico
  on public.avisos_enviados (kind, ref, destinatario_id, canal);
create index if not exists avisos_enviados_pendientes
  on public.avisos_enviados (status, created_at) where status in ('pendiente', 'error');
create index if not exists avisos_enviados_plant_time
  on public.avisos_enviados (plant_id, created_at desc);
alter table public.avisos_enviados enable row level security;

drop policy if exists avisos_enviados_member_read on public.avisos_enviados;
create policy avisos_enviados_member_read on public.avisos_enviados
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.avisos_enviados from anon;
revoke insert, update, delete on public.avisos_enviados from authenticated;
grant select on public.avisos_enviados to authenticated;
