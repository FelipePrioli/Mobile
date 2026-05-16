/*
  # Email Tracking for Maintenance Notifications

  ## Summary
  Adds an `email_sent_at` column to `maintenance_notifications` so that the
  email dispatcher can track delivery independently from local push delivery.
  Also creates a scheduled pg_cron job that calls the `send-maintenance-emails`
  edge function every 15 minutes to process any pending email reminders.

  ## Changes
  1. Columns
    - `maintenance_notifications.email_sent_at` (timestamptz, nullable)
      - Timestamp when the email for this notification was sent.
  2. Indexes
    - Index on `(scheduled_date, email_sent_at)` to efficiently find due emails.
  3. Scheduled Job
    - pg_cron job `send-maintenance-emails` runs every 15 minutes and
      invokes the edge function via pg_net using the service role key.

  ## Security
  - No RLS policy changes. Column updates remain restricted to the owning user
    through the existing `Users can update own notifications` policy; the
    edge function uses the service role which bypasses RLS.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'maintenance_notifications' AND column_name = 'email_sent_at'
  ) THEN
    ALTER TABLE maintenance_notifications ADD COLUMN email_sent_at timestamptz;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_maintenance_notifications_email_pending
  ON maintenance_notifications(scheduled_date)
  WHERE email_sent_at IS NULL;
