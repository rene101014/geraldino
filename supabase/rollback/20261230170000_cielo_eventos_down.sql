-- Revierte 20261230170000_cielo_eventos.sql. No toca los datos del sitio.
-- OJO: BORRA las reservas, pagos e historial de Cielo. Descarga antes la
--      copia con "Guardar copia" en /admin/eventos/cielo.
begin;
drop table public.cielo_revision;
do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc
           where pronamespace = 'public'::regnamespace and proname like 'cielo\_%' loop
    execute format('drop function %s', f);
  end loop;
end $$;
drop schema cielo cascade;
commit;
