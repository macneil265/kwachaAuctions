ALTER TABLE escrow_records
  ADD COLUMN payment_reminder_24_sent BOOLEAN DEFAULT FALSE NOT NULL,
  ADD COLUMN payment_reminder_4_sent BOOLEAN DEFAULT FALSE NOT NULL,
  ADD COLUMN payment_overdue_notified BOOLEAN DEFAULT FALSE NOT NULL;
