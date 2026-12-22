-- Quiet notice-by email: one send per 14-day window (optional alertEmail).
ALTER TABLE "household_contracts"
  ADD COLUMN IF NOT EXISTS "notice_reminder_sent_at" timestamp with time zone;
