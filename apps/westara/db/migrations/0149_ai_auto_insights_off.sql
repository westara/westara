-- Per-user self-service objection (Art. 21 GDPR) to automatic AI insights.
-- Default on (false = not objected). The timestamp is set when switched off
-- and cleared when switched back on; the audit_log row is the record.
-- Column add only: existing user_settings RLS policies stay as they are.
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "ai_auto_insights_off" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "ai_auto_insights_off_at" timestamp with time zone;
