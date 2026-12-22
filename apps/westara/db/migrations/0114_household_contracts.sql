-- Household contracts v1: per-captain gate, obligation rows, Actuals link.
-- Detection is a proposal; dossier dates are user-typed. See docs/household-contracts-v1.md.

ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "contracts_enabled" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "household_contracts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "display_name" text NOT NULL DEFAULT '',
  "category" text,
  "last_amount" numeric(18, 2),
  "currency" char(3) NOT NULL DEFAULT 'EUR',
  "cadence" text NOT NULL DEFAULT 'monthly',
  "source" text NOT NULL DEFAULT 'user',
  "confidence" numeric(4, 3),
  "status" text NOT NULL DEFAULT 'active',
  "reject_key" text,
  "kind" text,
  "start_date" date,
  "minimum_term_until" date,
  "notice_period_days" integer,
  "notice_by" date,
  "next_renewal" date,
  "customer_number" text,
  "payment_account_id" uuid,
  "notes" text,
  "legal_obligation" boolean,
  "monthly_equivalent" numeric(18, 2),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "household_contracts_user_id_profiles_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "household_contracts_payment_account_id_accounts_id_fk"
    FOREIGN KEY ("payment_account_id") REFERENCES "public"."accounts"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "household_contracts_cadence_chk"
    CHECK ("cadence" IN ('weekly', 'monthly', 'quarterly', 'yearly', 'irregular')),
  CONSTRAINT "household_contracts_source_chk"
    CHECK ("source" IN ('rule', 'pattern', 'user', 'ask')),
  CONSTRAINT "household_contracts_status_chk"
    CHECK ("status" IN ('suggested', 'active', 'paused', 'ended', 'rejected')),
  CONSTRAINT "household_contracts_kind_chk"
    CHECK ("kind" IS NULL OR "kind" IN (
      'rent', 'utility', 'telecom', 'insurance',
      'membership', 'streaming', 'loan', 'other'
    ))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "household_contracts_user_status_idx"
  ON "household_contracts" ("user_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "household_contracts_user_reject_key_idx"
  ON "household_contracts" ("user_id", "reject_key")
  WHERE "reject_key" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "household_contracts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "household_contracts"
  AS PERMISSIVE FOR SELECT TO public
  USING ("household_contracts"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_contracts"
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ("household_contracts"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_contracts"
  AS PERMISSIVE FOR UPDATE TO public
  USING ("household_contracts"."user_id" = (select captain.uid()))
  WITH CHECK ("household_contracts"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_contracts"
  AS PERMISSIVE FOR DELETE TO public
  USING ("household_contracts"."user_id" = (select captain.uid()));
--> statement-breakpoint
ALTER TABLE "budget_transactions"
  ADD COLUMN IF NOT EXISTS "contract_id" uuid;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'budget_transactions_contract_id_fkey'
  ) THEN
    ALTER TABLE "budget_transactions"
      ADD CONSTRAINT "budget_transactions_contract_id_fkey"
      FOREIGN KEY ("contract_id") REFERENCES "household_contracts"("id")
      ON DELETE SET NULL;
  END IF;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "budget_transactions_contract_id_idx"
  ON "budget_transactions" ("contract_id")
  WHERE "contract_id" IS NOT NULL;
