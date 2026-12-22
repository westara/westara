-- Link a processed Stripe webhook to the household named in its metadata.
-- Older rows stay null. No FK: the idempotency row outlives the household.

ALTER TABLE "billing_stripe_events"
  ADD COLUMN IF NOT EXISTS "household_id" uuid;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_stripe_events_household_id_idx"
  ON "billing_stripe_events" ("household_id");
