-- Grapalia · Permisos del service role que faltaban (2026-12-14)
--
-- En esta base el rol service_role no recibe permisos por defecto sobre tablas y funciones
-- nuevas: cada migración los tiene que dar. 20261212_fase_a, 20261224_planillas_papel y
-- 20261225_poe_versiones no los daban, así que las rutas del servidor (que usan la clave
-- service role) recibían "permission denied". Síntomas en producción: /poe decía que faltaba
-- la migración 20261225 aunque estaba aplicada, y lo mismo /papel con la 20261224.
--
-- Idempotente. No cambia RLS ni los permisos de anon y authenticated.

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.planillas_papel, public.poe_documentos,
                 public.issued_documents, public.dt_activities, public.reception_logs
      to service_role;
    grant execute on function public.publicar_poe(uuid, text, text, date, text, text, text, text, integer, uuid, text)
      to service_role;
    grant execute on function public.is_plant_admin(uuid) to service_role;
  end if;
end $$;

-- Comprobación (las dos tienen que dar 0 filas):
-- select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
--  where n.nspname = 'public' and c.relkind = 'r' and not has_table_privilege('service_role', c.oid, 'select');
-- select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public' and not has_function_privilege('service_role', p.oid, 'execute');
