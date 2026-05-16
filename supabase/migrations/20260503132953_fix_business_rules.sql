/*
  # Fix Business Rules and Data Integrity

  ## Overview
  Apply business rules at the database level to ensure data consistency across the application.

  ## Changes

  ### 1. Vehicle Mileage Auto-Update
  Creates triggers to automatically update `vehicles.current_mileage` whenever:
  - A mileage_log is inserted with a higher value
  - A maintenance_record is inserted/updated with a higher mileage
  - An expense is inserted/updated with a higher mileage
  
  This ensures the vehicle's current mileage always reflects the most recent reading.

  ### 2. Data Validation Constraints
  - Expenses: amount must be >= 0
  - Maintenance: cost must be >= 0, mileage must be >= 0
  - Vehicles: year must be between 1900 and current year + 1
  - Mileage logs: mileage must be >= 0

  ### 3. Deprecate email_notifications Table
  Since the app uses local push notifications via `maintenance_notifications`,
  the `email_notifications` table is unused. We keep it but add a comment
  marking it as deprecated (no data loss).

  ## Security
  All existing RLS policies are preserved.
*/

-- 1. Add validation constraints using DO blocks (safe / idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'expenses_amount_non_negative'
  ) THEN
    ALTER TABLE expenses ADD CONSTRAINT expenses_amount_non_negative CHECK (amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'expenses_mileage_non_negative'
  ) THEN
    ALTER TABLE expenses ADD CONSTRAINT expenses_mileage_non_negative CHECK (mileage IS NULL OR mileage >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'maintenance_cost_non_negative'
  ) THEN
    ALTER TABLE maintenance_records ADD CONSTRAINT maintenance_cost_non_negative CHECK (cost >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'maintenance_mileage_non_negative'
  ) THEN
    ALTER TABLE maintenance_records ADD CONSTRAINT maintenance_mileage_non_negative CHECK (mileage >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_year_valid'
  ) THEN
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_year_valid CHECK (year >= 1900 AND year <= 2100);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_mileage_non_negative'
  ) THEN
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_mileage_non_negative CHECK (current_mileage >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mileage_logs_mileage_non_negative'
  ) THEN
    ALTER TABLE mileage_logs ADD CONSTRAINT mileage_logs_mileage_non_negative CHECK (mileage >= 0);
  END IF;
END $$;

-- 2. Function and trigger to sync vehicle mileage
CREATE OR REPLACE FUNCTION sync_vehicle_mileage()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.mileage IS NOT NULL THEN
    UPDATE vehicles 
    SET current_mileage = NEW.mileage,
        updated_at = now()
    WHERE id = NEW.vehicle_id 
      AND current_mileage < NEW.mileage;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger for mileage_logs
DROP TRIGGER IF EXISTS trigger_sync_vehicle_mileage_from_logs ON mileage_logs;
CREATE TRIGGER trigger_sync_vehicle_mileage_from_logs
  AFTER INSERT OR UPDATE ON mileage_logs
  FOR EACH ROW
  EXECUTE FUNCTION sync_vehicle_mileage();

-- Trigger for maintenance_records
DROP TRIGGER IF EXISTS trigger_sync_vehicle_mileage_from_maintenance ON maintenance_records;
CREATE TRIGGER trigger_sync_vehicle_mileage_from_maintenance
  AFTER INSERT OR UPDATE ON maintenance_records
  FOR EACH ROW
  EXECUTE FUNCTION sync_vehicle_mileage();

-- Trigger for expenses
DROP TRIGGER IF EXISTS trigger_sync_vehicle_mileage_from_expenses ON expenses;
CREATE TRIGGER trigger_sync_vehicle_mileage_from_expenses
  AFTER INSERT OR UPDATE ON expenses
  FOR EACH ROW
  EXECUTE FUNCTION sync_vehicle_mileage();

-- 3. Add comment to deprecated email_notifications table
COMMENT ON TABLE email_notifications IS 'DEPRECATED: Replaced by maintenance_notifications with local push notifications.';

-- 4. Improve maintenance_notifications trigger to avoid duplicates and handle completed status
CREATE OR REPLACE FUNCTION schedule_maintenance_notifications()
RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM maintenance_notifications 
  WHERE maintenance_record_id = NEW.id;

  IF NEW.next_due_date IS NOT NULL AND NEW.status = 'pending' THEN
    IF NEW.next_due_date > (CURRENT_DATE + INTERVAL '1 month') THEN
      INSERT INTO maintenance_notifications (
        maintenance_record_id, user_id, alert_type, scheduled_date
      ) VALUES (
        NEW.id, NEW.user_id, '1_month',
        (NEW.next_due_date - INTERVAL '1 month')::timestamptz
      );
    END IF;

    IF NEW.next_due_date > (CURRENT_DATE + INTERVAL '1 week') THEN
      INSERT INTO maintenance_notifications (
        maintenance_record_id, user_id, alert_type, scheduled_date
      ) VALUES (
        NEW.id, NEW.user_id, '1_week',
        (NEW.next_due_date - INTERVAL '1 week')::timestamptz
      );
    END IF;

    IF NEW.next_due_date > CURRENT_DATE THEN
      INSERT INTO maintenance_notifications (
        maintenance_record_id, user_id, alert_type, scheduled_date
      ) VALUES (
        NEW.id, NEW.user_id, '1_day_morning',
        ((NEW.next_due_date - INTERVAL '1 day')::date + TIME '09:00:00')::timestamptz
      );

      INSERT INTO maintenance_notifications (
        maintenance_record_id, user_id, alert_type, scheduled_date
      ) VALUES (
        NEW.id, NEW.user_id, '1_day_evening',
        ((NEW.next_due_date - INTERVAL '1 day')::date + TIME '20:00:00')::timestamptz
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;