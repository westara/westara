-- Drops the Darlehensbetrag. The Übersicht Finanzierung card hides again.
ALTER TABLE "accounts" DROP CONSTRAINT IF EXISTS "accounts_original_principal_positive_chk";
ALTER TABLE "accounts" DROP CONSTRAINT IF EXISTS "accounts_original_principal_loan_chk";
ALTER TABLE "accounts" DROP COLUMN IF EXISTS "original_principal";
