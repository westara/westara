-- When a referred household pays, record that payment and the two grants.
-- The 14-day hold and the 90-day window live in the app, not in this table.
-- Rollback: drop the four columns.

ALTER TABLE "referral_attributions"
  ADD COLUMN IF NOT EXISTS "referred_paid_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "reward_skipped_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "referrer_granted_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "referred_granted_at" timestamptz;
