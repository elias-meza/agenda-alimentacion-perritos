-- Programacion automatica de recordatorios antes de cada jornada (AM y PM)
-- Copia este archivo como supabase/recordatorios_cron.sql (ignorado en git)
-- y reemplaza <PROJECT_REF> y <CRON_SECRET> antes de ejecutar en Supabase SQL Editor.
--
-- Prerrequisitos en Supabase:
-- 1) Desplegar la Edge Function:
--      npx supabase functions deploy enviar-recordatorios-jornada --no-verify-jwt
--    (la funcion valida internamente x-cron-secret o token admin/service_role)
-- 2) Configurar Secrets de la Edge Function en Supabase Dashboard -> Edge Functions -> Secrets:
--      GMAIL_USER = turnoperruno@gmail.com
--      GMAIL_APP_PASSWORD = <Contrasena de aplicacion de 16 caracteres de Google para turnoperruno@gmail.com>
--      CRON_SECRET = <Una clave secreta larga aleatoria>
-- 3) Habilitar las extensiones pg_cron y pg_net en Database -> Extensions (o ejecutar abajo).

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Limpiar jobs previos si existieran
do $$
begin
  perform cron.unschedule('recordatorio-jornada-am');
exception when others then null;
end;
$$;

do $$
begin
  perform cron.unschedule('recordatorio-jornada-pm');
exception when others then null;
end;
$$;

-- Recordatorio AM (antes de la jornada 08:00 - 10:30):
-- Se dispara a las 10:00 y 11:00 UTC para cubrir 07:00 AM en horario -03:00 (verano)
-- y 07:00 AM en horario -04:00 (invierno) de America/Santiago.
-- La tabla envios_recordatorio garantiza que cada turno reciba el correo UNA sola vez.
select cron.schedule(
  'recordatorio-jornada-am',
  '0 10,11 * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/enviar-recordatorios-jornada',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Recordatorio PM (antes de la jornada 18:30 - 21:00):
-- Se dispara a las 20:30 y 21:30 UTC para cubrir 17:30 PM en horario -03:00 (verano)
-- y 17:30 PM en horario -04:00 (invierno) de America/Santiago.
select cron.schedule(
  'recordatorio-jornada-pm',
  '30 20,21 * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/enviar-recordatorios-jornada',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);
