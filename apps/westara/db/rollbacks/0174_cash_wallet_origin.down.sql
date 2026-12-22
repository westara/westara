-- Rollback for 0174_cash_wallet_origin (manual; never run by the migrator).
-- Drops exactly the check, cash_origin and cash_explainer_dismissed_at. The
-- card then never shows the "first" explainer (flag-on only anyway). Also
-- remove the journal entry idx 174 / drizzle.__drizzle_migrations row before
-- re-applying.
ALTER TABLE "accounts" DROP CONSTRAINT IF EXISTS "accounts_cash_origin_check";
ALTER TABLE "accounts" DROP COLUMN IF EXISTS "cash_origin";
ALTER TABLE "accounts" DROP COLUMN IF EXISTS "cash_explainer_dismissed_at";
