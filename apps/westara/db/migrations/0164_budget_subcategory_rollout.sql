-- Ops-only rollout flag for the subcategory catalogue.
-- Captains do not read this column. Default off.
ALTER TABLE "platform_budget_settings"
  ADD COLUMN IF NOT EXISTS "subcategory_rollout" text DEFAULT 'off' NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'platform_budget_settings_subcategory_rollout_check'
  ) THEN
    ALTER TABLE "platform_budget_settings"
      ADD CONSTRAINT "platform_budget_settings_subcategory_rollout_check"
      CHECK (
        "subcategory_rollout" IN ('off', 'householdOptIn', 'all')
      );
  END IF;
END $$;
