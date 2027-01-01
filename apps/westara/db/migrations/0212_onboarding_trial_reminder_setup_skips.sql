-- Two per-captain dismissals, so phone and desktop agree.
-- setup_skipped_steps: Einrichten steps put off with „Später“. Step ids only.
--   NULL = never stored; the browser's own list is taken over once.
-- signup_trial_reminder_dismissed_at: the calm note before the Solo trial ends.
-- Additive: nullable, no default, no backfill. No names or amounts.
-- Rollback: apps/westara/db/rollbacks/0212_onboarding_trial_reminder_setup_skips.down.sql
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "setup_skipped_steps" jsonb,
  ADD COLUMN IF NOT EXISTS "signup_trial_reminder_dismissed_at" timestamp with time zone;
