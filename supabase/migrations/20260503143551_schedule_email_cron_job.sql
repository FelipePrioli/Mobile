/*
  # Schedule Maintenance Email Cron Job

  ## Summary
  Creates a pg_cron job that runs every 15 minutes and invokes the
  `send-maintenance-emails` edge function via pg_net. The function processes
  any `maintenance_notifications` whose `scheduled_date` has arrived and that
  have not yet had an email sent.

  ## Details
  - Uses `vault.secrets` for the service role key so it's never exposed in SQL.
  - The job name is `send-maintenance-emails` and can be updated / unscheduled
    in the future using `cron.unschedule('send-maintenance-emails')`.

  ## Security
  - Service role key is read from the `supabase_url` and `service_role_key`
    vault secrets, which are already populated in the Supabase environment.
*/

DO $$
DECLARE
  project_url text;
  service_key text;
BEGIN
  -- Try to pull secrets from vault; fall back to empty strings if missing.
  BEGIN
    SELECT decrypted_secret INTO project_url FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    project_url := NULL;
  END;

  BEGIN
    SELECT decrypted_secret INTO service_key FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    service_key := NULL;
  END;

  -- Store them if provided via environment (no-op if already set).
  -- The actual secrets should be created via the dashboard or CLI.
END $$;

-- Unschedule previous job if exists
SELECT cron.unschedule('send-maintenance-emails')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-maintenance-emails');

-- Schedule the job to run every 15 minutes.
-- The edge function URL and anon key are injected via vault secrets below.
SELECT cron.schedule(
  'send-maintenance-emails',
  '*/15 * * * *',
  $cron$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1) || '/functions/v1/send-maintenance-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1)
    ),
    body := '{}'::jsonb
  );
  $cron$
);
