-- Rollback for 0208_referral_reward_stripe_credited (manual; never run by the migrator).
-- Drops only the 0208 columns. Leaves the 0207 settle columns in place.
--
-- Do not run this after the first settle: dropping the Stripe credit markers,
-- reservations, and intent timestamps removes the double-credit guard. An
-- app-only rollback is safe because old code ignores these nullable columns.

ALTER TABLE "referral_attributions" DROP COLUMN IF EXISTS "referrer_stripe_credited_at";
ALTER TABLE "referral_attributions" DROP COLUMN IF EXISTS "referred_stripe_credited_at";
ALTER TABLE "referral_attributions" DROP COLUMN IF EXISTS "referrer_ledger_reserved_at";
ALTER TABLE "referral_attributions" DROP COLUMN IF EXISTS "referred_ledger_reserved_at";
ALTER TABLE "referral_attributions" DROP COLUMN IF EXISTS "referrer_stripe_intent_at";
ALTER TABLE "referral_attributions" DROP COLUMN IF EXISTS "referred_stripe_intent_at";
