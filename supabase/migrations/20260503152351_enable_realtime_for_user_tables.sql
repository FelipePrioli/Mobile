/*
  # Enable Realtime Publication

  ## Summary
  Adds the user-facing tables to the `supabase_realtime` publication so the
  mobile client can receive live INSERT / UPDATE / DELETE events via
  Postgres Changes. This fulfills the RNF07 non-functional requirement of
  automatic synchronization between mobile and web in real time.

  ## Tables Added to supabase_realtime
  - vehicles
  - expenses
  - maintenance_records
  - mileage_logs

  ## Security
  - No RLS changes. Row-Level Security continues to scope each subscription
    to the authenticated user (user_id = auth.uid()).
*/

DO $$
DECLARE
  t text;
  tables text[] := ARRAY['vehicles', 'expenses', 'maintenance_records', 'mileage_logs'];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', t);
    END IF;
  END LOOP;
END $$;
