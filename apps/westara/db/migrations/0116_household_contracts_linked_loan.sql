-- Contract dossier: optional FK to a loan-eligible `other` account.
-- Payment account stays cash-only (Giro that pays the installment).
-- See docs/household-contracts-v1.md.

ALTER TABLE "household_contracts"
  ADD COLUMN IF NOT EXISTS "linked_loan_account_id" uuid;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'household_contracts_linked_loan_account_id_accounts_id_fk'
  ) THEN
    ALTER TABLE "household_contracts"
      ADD CONSTRAINT "household_contracts_linked_loan_account_id_accounts_id_fk"
      FOREIGN KEY ("linked_loan_account_id") REFERENCES "accounts"("id")
      ON DELETE set null ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "household_contracts_linked_loan_idx"
  ON "household_contracts" ("linked_loan_account_id")
  WHERE "linked_loan_account_id" IS NOT NULL;
--> statement-breakpoint
-- Heal: a loan-eligible `other` stored as payment account moves to linked loan.
UPDATE "household_contracts" AS c
SET
  "linked_loan_account_id" = COALESCE(c."linked_loan_account_id", c."payment_account_id"),
  "payment_account_id" = NULL
FROM "accounts" AS a
WHERE c."payment_account_id" = a."id"
  AND a."account_type" = 'other'
  AND NOT EXISTS (
    SELECT 1
    FROM "bank_ais_connections" AS b
    WHERE b."account_id" = a."id"
      AND lower(coalesce(b."remote_kind", '')) = 'membership'
  );
--> statement-breakpoint
-- Drop leftover non-cash payment hosts (depot, membership other, illiquid).
UPDATE "household_contracts" AS c
SET "payment_account_id" = NULL
FROM "accounts" AS a
WHERE c."payment_account_id" = a."id"
  AND a."account_type" IS DISTINCT FROM 'bank_cash';
