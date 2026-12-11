-- Permisos del servidor sobre las tablas de avisos. Aplicar después de 20261214_avisos.sql. Idempotente.
-- En producción el rol service_role no recibe permisos automáticos sobre tablas nuevas
-- (igual que con material_specs en 20261213_coa.sql), así que el panel no podía guardar
-- destinatarios ("No se pudo guardar el destinatario") ni el cron registrar envíos.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant select, insert, update on public.avisos_destinatarios to service_role;
    grant select, insert, update on public.avisos_enviados to service_role;
  end if;
end $$;
