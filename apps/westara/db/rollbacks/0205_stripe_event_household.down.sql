DROP INDEX IF EXISTS "billing_stripe_events_household_id_idx";
ALTER TABLE "billing_stripe_events" DROP COLUMN IF EXISTS "household_id";
