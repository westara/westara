-- Roll back 0199_stripe_mode_ids. Drops sandbox id columns only.

DROP INDEX IF EXISTS "household_billing_stripe_customer_id_sandbox_idx";

DROP INDEX IF EXISTS "household_billing_stripe_subscription_id_sandbox_idx";

ALTER TABLE "household_billing"
  DROP COLUMN IF EXISTS "stripe_customer_id_sandbox";

ALTER TABLE "household_billing"
  DROP COLUMN IF EXISTS "stripe_subscription_id_sandbox";

ALTER TABLE "household_billing_archive"
  DROP COLUMN IF EXISTS "stripe_customer_id_sandbox";

ALTER TABLE "household_billing_archive"
  DROP COLUMN IF EXISTS "stripe_subscription_id_sandbox";
