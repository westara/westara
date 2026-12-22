-- Illiquid accounts Layer 1: four account_type values, dedicated columns,
-- remaining principal on loan `other`, per-person illiquid module gate.
-- Enum ADD VALUE must land before CHECKs that mention the new labels.
-- CHECK compares account_type::text so this file can run in one transaction.

ALTER TYPE "account_type" ADD VALUE IF NOT EXISTS 'home';
--> statement-breakpoint
ALTER TYPE "account_type" ADD VALUE IF NOT EXISTS 'property';
--> statement-breakpoint
ALTER TYPE "account_type" ADD VALUE IF NOT EXISTS 'vehicle';
--> statement-breakpoint
ALTER TYPE "account_type" ADD VALUE IF NOT EXISTS 'valuable';
--> statement-breakpoint
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "purchase_amount" numeric(18, 2);
--> statement-breakpoint
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "purchase_date" date;
--> statement-breakpoint
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "your_value" numeric(18, 2);
--> statement-breakpoint
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "value_as_of" date;
--> statement-breakpoint
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "include_in_total" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "linked_loan_account_id" uuid;
--> statement-breakpoint
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "illiquid_meta" jsonb;
--> statement-breakpoint
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "remaining_principal" numeric(18, 2);
--> statement-breakpoint
ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "remaining_principal_as_of" date;
--> statement-breakpoint
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "sachwerte_enabled" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'accounts_linked_loan_account_id_fkey'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_linked_loan_account_id_fkey"
      FOREIGN KEY ("linked_loan_account_id") REFERENCES "accounts"("id")
      ON DELETE SET NULL;
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_linked_loan_account_id_uidx"
  ON "accounts" ("linked_loan_account_id")
  WHERE "linked_loan_account_id" IS NOT NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_remaining_principal_other_chk'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_remaining_principal_other_chk"
      CHECK ("remaining_principal" IS NULL OR "account_type" = 'other');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_remaining_principal_as_of_other_chk'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_remaining_principal_as_of_other_chk"
      CHECK ("remaining_principal_as_of" IS NULL OR "account_type" = 'other');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_your_value_nonnegative_chk'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_your_value_nonnegative_chk"
      CHECK ("your_value" IS NULL OR "your_value" >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_purchase_amount_nonnegative_chk'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_purchase_amount_nonnegative_chk"
      CHECK ("purchase_amount" IS NULL OR "purchase_amount" >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_linked_loan_illiquid_chk'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_linked_loan_illiquid_chk"
      CHECK (
        "linked_loan_account_id" IS NULL
        OR "account_type"::text IN ('home', 'property', 'vehicle', 'valuable')
      );
  END IF;
END $$;
