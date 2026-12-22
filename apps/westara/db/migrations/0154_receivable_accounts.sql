-- Loans given ("Verliehenes Geld"). Additive only.
-- Postgres will not use a new enum label until the adding transaction commits.
-- These tables do not reference the new label. COMMIT matches 0133 so a later
-- statement in this file is not in the same transaction as ADD VALUE.
-- The migrator's own COMMIT then finds no open transaction, which Postgres accepts.

ALTER TYPE "public"."account_type" ADD VALUE IF NOT EXISTS 'receivable';
--> statement-breakpoint
COMMIT;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "receivable_terms" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL UNIQUE REFERENCES "accounts"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "plan_kind" text NOT NULL DEFAULT 'open',
  "instalment" numeric(18, 2),
  "first_due" date,
  "due_date" date,
  "interest_rate_pa" numeric(7, 4),
  "match_key" text,
  "closed_reason" text,
  "closed_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "receivable_terms_plan_kind_check"
    CHECK ("plan_kind" IN ('one_off', 'monthly', 'open')),
  CONSTRAINT "receivable_terms_closed_reason_check"
    CHECK ("closed_reason" IS NULL OR "closed_reason" IN ('repaid', 'forgiven', 'written_off'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "receivable_terms_user_idx"
  ON "receivable_terms" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "receivable_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "amount" numeric(18, 2) NOT NULL,
  "currency" char(3) NOT NULL,
  "date" date NOT NULL,
  "budget_transaction_id" uuid REFERENCES "budget_transactions"("id") ON DELETE SET NULL,
  "source" text NOT NULL DEFAULT 'user',
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "receivable_events_kind_check"
    CHECK ("kind" IN ('payout', 'repayment', 'interest', 'forgiveness', 'write_off', 'adjustment')),
  CONSTRAINT "receivable_events_source_check"
    CHECK ("source" IN ('user', 'suggest_confirmed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "receivable_events_account_date_idx"
  ON "receivable_events" ("account_id", "date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "receivable_events_user_idx"
  ON "receivable_events" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "receivable_match_rejects" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "budget_transaction_id" uuid NOT NULL REFERENCES "budget_transactions"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "receivable_match_rejects_pair_unique"
    UNIQUE ("account_id", "budget_transaction_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "receivable_match_rejects_user_idx"
  ON "receivable_match_rejects" ("user_id");
--> statement-breakpoint
ALTER TABLE "receivable_terms" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "receivable_terms" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "receivable_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "receivable_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "receivable_match_rejects" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "receivable_match_rejects" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "receivable_terms_select" ON "receivable_terms"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_terms_insert" ON "receivable_terms"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_terms_update" ON "receivable_terms"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_terms_delete" ON "receivable_terms"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_events_select" ON "receivable_events"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_events_insert" ON "receivable_events"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_events_update" ON "receivable_events"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_events_delete" ON "receivable_events"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_match_rejects_select" ON "receivable_match_rejects"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_match_rejects_insert" ON "receivable_match_rejects"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_match_rejects_update" ON "receivable_match_rejects"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "receivable_match_rejects_delete" ON "receivable_match_rejects"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "receivable_terms" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "receivable_events" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "receivable_match_rejects" TO captain_app;
  END IF;
END $$;
