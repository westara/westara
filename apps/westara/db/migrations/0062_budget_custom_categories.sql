ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "budget_custom_categories" jsonb NOT NULL DEFAULT '[]'::jsonb;