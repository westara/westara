-- Per-mode Stripe ids. Existing columns stay the live customer and subscription.
-- Sandbox columns start null. No backfill and no rewrite of live rows.

ALTER TABLE "household_billing"
  ADD COLUMN IF NOT EXISTS "stripe_customer_id_sandbox" text;

ALTER TABLE "household_billing"
  ADD COLUMN IF NOT EXISTS "stripe_subscription_id_sandbox" text;

CREATE INDEX IF NOT EXISTS "household_billing_stripe_customer_id_sandbox_idx"
  ON "household_billing" ("stripe_customer_id_sandbox")
  WHERE "stripe_customer_id_sandbox" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "household_billing_stripe_subscription_id_sandbox_idx"
  ON "household_billing" ("stripe_subscription_id_sandbox")
  WHERE "stripe_subscription_id_sandbox" IS NOT NULL;

ALTER TABLE "household_billing_archive"
  ADD COLUMN IF NOT EXISTS "stripe_customer_id_sandbox" text;

ALTER TABLE "household_billing_archive"
  ADD COLUMN IF NOT EXISTS "stripe_subscription_id_sandbox" text;
