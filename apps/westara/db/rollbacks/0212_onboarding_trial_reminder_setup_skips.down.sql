-- Drops the stored „Später“ list and the trial note dismissal. Both only hide UI.
ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "signup_trial_reminder_dismissed_at";
ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "setup_skipped_steps";
