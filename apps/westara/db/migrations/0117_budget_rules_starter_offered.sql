-- Remember Autopilot starter needles already offered (including captain-deleted).
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "budget_rules_starter_offered" jsonb NOT NULL DEFAULT '[]'::jsonb;
