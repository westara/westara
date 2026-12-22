-- Actuals receipt evidence (Amazon Order History). No CSV blob.
-- Title is household-book-envelope ciphertext when BOOK_SECRETS_KEY is set.

CREATE TABLE IF NOT EXISTS "budget_receipt_matches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "identity_id" uuid NOT NULL REFERENCES "budget_transactions"("id") ON DELETE CASCADE,
  "source" text NOT NULL,
  "source_hash" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "budget_receipt_matches_identity_hash_unique"
  ON "budget_receipt_matches" ("user_id", "identity_id", "source_hash");

CREATE TABLE IF NOT EXISTS "budget_receipt_lines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "budget_receipt_matches"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "order_id" text,
  "order_date" date,
  "asin" text,
  "title" text NOT NULL DEFAULT '',
  "quantity" numeric(18, 4) NOT NULL DEFAULT 1,
  "amount" numeric(18, 2) NOT NULL,
  "status" text,
  "source_hash" text NOT NULL
);

CREATE INDEX IF NOT EXISTS "budget_receipt_lines_match_id_idx"
  ON "budget_receipt_lines" ("match_id");

ALTER TABLE "budget_receipt_matches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "budget_receipt_matches" FORCE ROW LEVEL SECURITY;
ALTER TABLE "budget_receipt_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "budget_receipt_lines" FORCE ROW LEVEL SECURITY;

CREATE POLICY "budget_receipt_matches_select" ON "budget_receipt_matches"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
CREATE POLICY "budget_receipt_matches_insert" ON "budget_receipt_matches"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
CREATE POLICY "budget_receipt_matches_delete" ON "budget_receipt_matches"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "budget_receipt_lines_select" ON "budget_receipt_lines"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
CREATE POLICY "budget_receipt_lines_insert" ON "budget_receipt_lines"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
CREATE POLICY "budget_receipt_lines_delete" ON "budget_receipt_lines"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, DELETE ON TABLE "budget_receipt_matches" TO captain_app;
    GRANT SELECT, INSERT, DELETE ON TABLE "budget_receipt_lines" TO captain_app;
  END IF;
END $$;
