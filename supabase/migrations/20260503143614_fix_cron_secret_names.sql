/*
  # Fix cron job to use available vault secret names

  ## Summary
  Updates the scheduled `send-maintenance-emails` cron job to reference the
  secret names that are actually present in the Supabase vault
  (`SUPABASE_SERVICE_ROLE_KEY`) and the hardcoded project URL, since the
  project URL is a public value.

  ## Changes
  - Unschedules the previous job and re-creates it with corrected references.
*/

SELECT cron.unschedule('send-maintenance-emails')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-maintenance-emails');

SELECT cron.schedule(
  'send-maintenance-emails',
  '*/15 * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://yfrxyzgxhttjmsdcsvqx.supabase.co/functions/v1/send-maintenance-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1)
    ),
    body := '{}'::jsonb
  );
  $cron$
);
