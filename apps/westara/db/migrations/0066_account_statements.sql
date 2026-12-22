-- Statement balance integrity ("Statement check" / Auszug-Prüfung).
-- Stores opening/closing + integrity result per bank import batch.
-- Distinct from Actuals duplicate reconcile and fleet logbook reconcile.

CREATE TABLE IF NOT EXISTS "account_statements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "account_id" uuid REFERENCES "accounts"("id") ON DELETE SET NULL,
  "period_start" date,
  "period_end" date,
  "opening_balance" numeric(18, 2),
  "closing_balance" numeric(18, 2),
  "currency" char(3) NOT NULL DEFAULT 'EUR',
  "source" text NOT NULL,
  "integrity_status" text NOT NULL,
  "integrity_delta" numeric(18, 2) NOT NULL DEFAULT 0,
  "signed_tx_sum" numeric(18, 2),
  "tx_count" integer NOT NULL DEFAULT 0,
  "iban" text,
  "multi_statement" boolean NOT NULL DEFAULT false,
  "file_label" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "account_statements_source_check"
    CHECK ("source" IN ('camt', 'csv', 'csv_manual', 'ais', 'manual')),
  CONSTRAINT "account_statements_integrity_status_check"
    CHECK ("integrity_status" IN ('balanced', 'gap', 'unknown'))
);

CREATE INDEX IF NOT EXISTS "account_statements_user_created_idx"
  ON "account_statements" ("user_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "account_statements_user_account_period_idx"
  ON "account_statements" ("user_id", "account_id", "period_end");

ALTER TABLE "account_statements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "account_statements" FORCE ROW LEVEL SECURITY;

CREATE POLICY "account_statements_select" ON "account_statements"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "account_statements_insert" ON "account_statements"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "account_statements_update" ON "account_statements"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "account_statements_delete" ON "account_statements"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

ALTER TABLE "budget_transactions"
  ADD COLUMN IF NOT EXISTS "statement_id" uuid
  REFERENCES "account_statements"("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "budget_transactions_statement_id_idx"
  ON "budget_transactions" ("statement_id")
  WHERE "statement_id" IS NOT NULL;
