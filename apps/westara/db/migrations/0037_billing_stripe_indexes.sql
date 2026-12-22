-- Webhook routing lookups on household_billing Stripe IDs
CREATE INDEX IF NOT EXISTS "household_billing_stripe_subscription_id_idx"
  ON "household_billing" ("stripe_subscription_id")
  WHERE "stripe_subscription_id" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "household_billing_stripe_customer_id_idx"
  ON "household_billing" ("stripe_customer_id")
  WHERE "stripe_customer_id" IS NOT NULL;