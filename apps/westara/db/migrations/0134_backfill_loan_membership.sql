-- Split leftover `other` into loan vs membership, then keep Restschuld on loan only.
-- Drop the Sonstiges checks first. A row that already stores Restschuld cannot
-- change type while those checks still require account_type = 'other'.
-- A live membership remote with no loan remote, no Restschuld, and no linked-loan
-- pointer becomes membership. Every other leftover `other` row is a loan.

ALTER TABLE "accounts" DROP CONSTRAINT IF EXISTS "accounts_remaining_principal_other_chk";--> statement-breakpoint
ALTER TABLE "accounts" DROP CONSTRAINT IF EXISTS "accounts_remaining_principal_as_of_other_chk";--> statement-breakpoint
UPDATE "accounts" AS a
SET "account_type" = 'membership'
WHERE a."account_type" = 'other'
  AND a."remaining_principal" IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "bank_ais_connections" AS c
    WHERE c."account_id" = a."id"
      AND c."status" <> 'revoked'
      AND c."remote_kind" = 'loan'
  )
  AND EXISTS (
    SELECT 1
    FROM "bank_ais_connections" AS c
    WHERE c."account_id" = a."id"
      AND c."status" <> 'revoked'
      AND c."remote_kind" = 'membership'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM "accounts" AS illiquid
    WHERE illiquid."linked_loan_account_id" = a."id"
  )
  AND NOT EXISTS (
    SELECT 1
    FROM "household_contracts" AS hc
    WHERE hc."linked_loan_account_id" = a."id"
  );--> statement-breakpoint
UPDATE "accounts"
SET "account_type" = 'loan'
WHERE "account_type" = 'other';--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_remaining_principal_loan_chk'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_remaining_principal_loan_chk"
      CHECK ("remaining_principal" IS NULL OR "account_type" = 'loan');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_remaining_principal_as_of_loan_chk'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_remaining_principal_as_of_loan_chk"
      CHECK ("remaining_principal_as_of" IS NULL OR "account_type" = 'loan');
  END IF;
END $$;
