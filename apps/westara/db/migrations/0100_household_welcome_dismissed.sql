ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "household_welcome_dismissed" jsonb NOT NULL DEFAULT '[]'::jsonb;
