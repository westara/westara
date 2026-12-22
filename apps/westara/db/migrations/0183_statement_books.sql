-- Statement books: managed strategies and report-priced funds.
-- A strategy is a value from a letter, not a ticker. A fund keeps an ISIN
-- and a redemption price the captain types. Neither is a day quote.
--
-- Rollback (manual, service role): db/rollbacks/0183_statement_books.down.sql

ALTER TABLE "user_instruments"
  ADD COLUMN IF NOT EXISTS "quote_mode" text NOT NULL DEFAULT 'market';
--> statement-breakpoint
ALTER TABLE "user_instruments"
  DROP CONSTRAINT IF EXISTS "user_instruments_quote_mode_chk";
--> statement-breakpoint
ALTER TABLE "user_instruments"
  ADD CONSTRAINT "user_instruments_quote_mode_chk"
  CHECK ("quote_mode" IN ('market', 'statement'));
--> statement-breakpoint
ALTER TABLE "holdings"
  ADD COLUMN IF NOT EXISTS "statement_as_of" date;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "statement_sleeves" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "label" text NOT NULL,
  "external_ref" text,
  "risk_label" text,
  "manager_label" text,
  "currency" char(3) NOT NULL DEFAULT 'EUR',
  "cost_basis_native" numeric(18, 2),
  "equity_pct" numeric(5, 2),
  "bond_pct" numeric(5, 2),
  "other_pct" numeric(5, 2),
  "notes" text,
  "include_in_total" boolean NOT NULL DEFAULT true,
  "cadence" text NOT NULL DEFAULT 'monthly',
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "statement_sleeves_cadence_chk"
    CHECK ("cadence" IN ('monthly', 'quarterly', 'yearly', 'none')),
  CONSTRAINT "statement_sleeves_mix_chk"
    CHECK (
      (
        "equity_pct" IS NULL
        AND "bond_pct" IS NULL
        AND "other_pct" IS NULL
      )
      OR (
        "equity_pct" BETWEEN 0 AND 100
        AND "bond_pct" BETWEEN 0 AND 100
        AND "other_pct" BETWEEN 0 AND 100
        AND abs("equity_pct" + "bond_pct" + "other_pct" - 100) <= 0.5
      )
    )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "statement_sleeves_user_idx"
  ON "statement_sleeves" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "statement_sleeves_account_idx"
  ON "statement_sleeves" ("account_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "statement_marks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "sleeve_id" uuid NOT NULL REFERENCES "statement_sleeves"("id") ON DELETE CASCADE,
  "value_native" numeric(18, 2) NOT NULL,
  "as_of" date NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "statement_marks_value_chk" CHECK ("value_native" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "statement_marks_sleeve_as_of_uidx"
  ON "statement_marks" ("sleeve_id", "as_of");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "statement_marks_user_idx"
  ON "statement_marks" ("user_id");
--> statement-breakpoint
ALTER TABLE "statement_sleeves" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "statement_sleeves" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "statement_marks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "statement_marks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "statement_sleeves_select" ON "statement_sleeves"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "statement_sleeves_insert" ON "statement_sleeves"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "statement_sleeves_update" ON "statement_sleeves"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "statement_sleeves_delete" ON "statement_sleeves"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "statement_marks_select" ON "statement_marks"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "statement_marks_insert" ON "statement_marks"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "statement_marks_update" ON "statement_marks"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "statement_marks_delete" ON "statement_marks"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "statement_sleeves" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "statement_marks" TO captain_app;
  END IF;
END $$;
