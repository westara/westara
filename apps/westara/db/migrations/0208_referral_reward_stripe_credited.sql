-- Durable markers for referral-month settlement (S2-2 / S2-A / S2-R1).
-- Stripe credit landed, per-side ledger reservation, and Stripe intent
-- (written before createBalanceTransaction so a lost response can be
-- reconciled after ~20 hours via metadata.attributionId + metadata.side).
-- Rollback: apps/westara/db/rollbacks/0208_referral_reward_stripe_credited.down.sql
-- (DROP COLUMN IF EXISTS only the columns below; do not touch 0207's columns).

ALTER TABLE "referral_attributions"
  ADD COLUMN IF NOT EXISTS "referrer_stripe_credited_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "referred_stripe_credited_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "referrer_ledger_reserved_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "referred_ledger_reserved_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "referrer_stripe_intent_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "referred_stripe_intent_at" timestamptz;
