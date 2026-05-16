/*
  # Add Notification Tracking

  ## Overview
  Add table to track scheduled maintenance notifications and their delivery status.

  ## New Tables
  
  ### `maintenance_notifications`
  Track scheduled notifications for maintenance reminders
  - `id` (uuid, primary key) - Unique notification identifier
  - `maintenance_record_id` (uuid, foreign key) - Reference to maintenance_records
  - `user_id` (uuid, foreign key) - Reference to auth.users
  - `alert_type` (text) - Type of alert: 1_month, 1_week, 1_day_morning, 1_day_evening
  - `scheduled_date` (timestamptz) - When the notification is scheduled
  - `notification_id` (text) - Expo notification ID for cancellation
  - `sent_at` (timestamptz, nullable) - When the notification was actually sent
  - `created_at` (timestamptz) - Record creation timestamp

  ## Security
  - Enable RLS on maintenance_notifications table
  - Users can only access their own notification records
  - Policies for SELECT, INSERT, UPDATE, DELETE operations

  ## Indexes
  - Index on maintenance_record_id for fast lookups
  - Index on user_id for user-specific queries
  - Index on scheduled_date for time-based queries
*/

-- Create maintenance_notifications table
CREATE TABLE IF NOT EXISTS maintenance_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  maintenance_record_id uuid REFERENCES maintenance_records(id) ON DELETE CASCADE NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  alert_type text NOT NULL CHECK (alert_type IN ('1_month', '1_week', '1_day_morning', '1_day_evening')),
  scheduled_date timestamptz NOT NULL,
  notification_id text,
  sent_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_maintenance_notifications_maintenance_id 
  ON maintenance_notifications(maintenance_record_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_notifications_user_id 
  ON maintenance_notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_notifications_scheduled_date 
  ON maintenance_notifications(scheduled_date);
CREATE INDEX IF NOT EXISTS idx_maintenance_notifications_alert_type 
  ON maintenance_notifications(alert_type);

-- Enable RLS
ALTER TABLE maintenance_notifications ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view own notifications"
  ON maintenance_notifications FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own notifications"
  ON maintenance_notifications FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own notifications"
  ON maintenance_notifications FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own notifications"
  ON maintenance_notifications FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Function to automatically schedule notifications when maintenance is created/updated
CREATE OR REPLACE FUNCTION schedule_maintenance_notifications()
RETURNS TRIGGER AS $$
BEGIN
  -- Delete existing notifications for this maintenance record
  DELETE FROM maintenance_notifications 
  WHERE maintenance_record_id = NEW.id;

  -- Only schedule if there's a next_due_date and status is not completed
  IF NEW.next_due_date IS NOT NULL AND NEW.status != 'completed' THEN
    -- Schedule 1 month notification
    IF NEW.next_due_date > (CURRENT_DATE + INTERVAL '1 month') THEN
      INSERT INTO maintenance_notifications (
        maintenance_record_id,
        user_id,
        alert_type,
        scheduled_date
      ) VALUES (
        NEW.id,
        NEW.user_id,
        '1_month',
        (NEW.next_due_date - INTERVAL '1 month')::timestamptz
      );
    END IF;

    -- Schedule 1 week notification
    IF NEW.next_due_date > (CURRENT_DATE + INTERVAL '1 week') THEN
      INSERT INTO maintenance_notifications (
        maintenance_record_id,
        user_id,
        alert_type,
        scheduled_date
      ) VALUES (
        NEW.id,
        NEW.user_id,
        '1_week',
        (NEW.next_due_date - INTERVAL '1 week')::timestamptz
      );
    END IF;

    -- Schedule 1 day morning notification
    IF NEW.next_due_date > CURRENT_DATE THEN
      INSERT INTO maintenance_notifications (
        maintenance_record_id,
        user_id,
        alert_type,
        scheduled_date
      ) VALUES (
        NEW.id,
        NEW.user_id,
        '1_day_morning',
        ((NEW.next_due_date - INTERVAL '1 day')::date + TIME '09:00:00')::timestamptz
      );
    END IF;

    -- Schedule 1 day evening notification
    IF NEW.next_due_date > CURRENT_DATE THEN
      INSERT INTO maintenance_notifications (
        maintenance_record_id,
        user_id,
        alert_type,
        scheduled_date
      ) VALUES (
        NEW.id,
        NEW.user_id,
        '1_day_evening',
        ((NEW.next_due_date - INTERVAL '1 day')::date + TIME '20:00:00')::timestamptz
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to schedule notifications
DROP TRIGGER IF EXISTS trigger_schedule_maintenance_notifications ON maintenance_records;
CREATE TRIGGER trigger_schedule_maintenance_notifications
  AFTER INSERT OR UPDATE ON maintenance_records
  FOR EACH ROW
  EXECUTE FUNCTION schedule_maintenance_notifications();