-- Darlehensbetrag: a loan's original principal, typed by the captain, so the
-- Übersicht can show how much of the loan is repaid against the Restschuld.
-- Additive: nullable, no default, no backfill. Only on `loan`, always > 0.
-- Rollback: apps/westara/db/rollbacks/0210_account_original_principal.down.sql
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "original_principal" numeric(18, 2);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_original_principal_loan_chk'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_original_principal_loan_chk"
      CHECK ("original_principal" IS NULL OR "account_type" = 'loan');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_original_principal_positive_chk'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_original_principal_positive_chk"
      CHECK ("original_principal" IS NULL OR "original_principal" > 0);
  END IF;
END $$;
