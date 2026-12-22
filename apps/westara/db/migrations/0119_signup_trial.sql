-- Product Solo signup trial: one grant per household, then Kostenlos.
ALTER TABLE "household_billing"
  ADD COLUMN IF NOT EXISTS "signup_trial_used_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "household_billing_archive"
  ADD COLUMN IF NOT EXISTS "signup_trial_used_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "household_billing_signup_trial_expire_idx"
  ON "household_billing" ("comped_until")
  WHERE "billing_mode" = 'trial';
