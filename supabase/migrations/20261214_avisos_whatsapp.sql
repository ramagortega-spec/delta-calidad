-- Avisos por WhatsApp (desvíos nuevos y recordatorio diario de lo que falta cargar).
-- Aplicar después de 20261213_coa.sql. Idempotente.
-- Se puede aplicar aunque los avisos estén apagados (AVISOS_WHATSAPP_HABILITADOS sin definir):
-- sin esa variable la aplicación no encola ni envía nada.

-- 1. Destinatarios por planta ------------------------------------------------
-- Quién recibe los avisos: el DT, el dueño o el encargado. Se editan desde Ajustes.
create table if not exists public.avisos_destinatarios (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  name text not null check (length(trim(name)) > 0),
  -- Número en formato internacional, solo dígitos (Argentina: 549 + área sin 0 + número sin 15).
  phone text not null check (phone ~ '^[1-9][0-9]{9,14}$'),
  desvios boolean not null default true,
  -- Severidad mínima del desvío que dispara el aviso.
  severidad_minima text not null default 'baja'
    check (severidad_minima in ('baja', 'media', 'alta', 'critica')),
  recordatorio boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create unique index if not exists avisos_destinatarios_plant_phone
  on public.avisos_destinatarios (plant_id, phone) where active;
alter table public.avisos_destinatarios enable row level security;

drop policy if exists avisos_destinatarios_member_read on public.avisos_destinatarios;
create policy avisos_destinatarios_member_read on public.avisos_destinatarios
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.avisos_destinatarios from anon;
revoke insert, update, delete on public.avisos_destinatarios from authenticated;
grant select on public.avisos_destinatarios to authenticated;

-- 2. Avisos encolados y enviados ---------------------------------------------
-- Cada fila es un mensaje a un destinatario. La clave única evita mandar dos veces el mismo
-- aviso (mismo desvío o mismo día de recordatorio) a la misma persona.
create table if not exists public.avisos_whatsapp (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references public.plants(id) on delete restrict,
  destinatario_id uuid not null references public.avisos_destinatarios(id) on delete restrict,
  kind text not null check (kind in ('desvio', 'recordatorio')),
  -- id de la CAPA (desvío) o fecha YYYY-MM-DD (recordatorio).
  ref text not null,
  phone text not null,
  template text not null,
  params jsonb not null default '[]'::jsonb,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'enviado', 'error', 'omitido')),
  attempts int not null default 0,
  wa_message_id text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create unique index if not exists avisos_whatsapp_unico
  on public.avisos_whatsapp (kind, ref, destinatario_id);
create index if not exists avisos_whatsapp_pendientes
  on public.avisos_whatsapp (status, created_at) where status in ('pendiente', 'error');
create index if not exists avisos_whatsapp_plant_time
  on public.avisos_whatsapp (plant_id, created_at desc);
alter table public.avisos_whatsapp enable row level security;

drop policy if exists avisos_whatsapp_member_read on public.avisos_whatsapp;
create policy avisos_whatsapp_member_read on public.avisos_whatsapp
  for select to authenticated using (public.is_plant_member(plant_id));
revoke all on public.avisos_whatsapp from anon;
revoke insert, update, delete on public.avisos_whatsapp from authenticated;
grant select on public.avisos_whatsapp to authenticated;
