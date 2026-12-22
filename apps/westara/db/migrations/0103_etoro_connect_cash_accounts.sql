-- eToro Cash-account Giro shells. Children of a depot Read-key connection.
-- Unique CID stays on etoro_connect_connections — never a second connection row.

CREATE TABLE IF NOT EXISTS "etoro_connect_cash_accounts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "connection_id" uuid NOT NULL REFERENCES "etoro_connect_connections"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "vendor_account_id" text NOT NULL,
  "currency" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "etoro_connect_cash_accounts_connection_vendor_uidx"
  ON "etoro_connect_cash_accounts" ("connection_id", "vendor_account_id");

CREATE UNIQUE INDEX IF NOT EXISTS "etoro_connect_cash_accounts_account_uidx"
  ON "etoro_connect_cash_accounts" ("account_id");

CREATE INDEX IF NOT EXISTS "etoro_connect_cash_accounts_user_idx"
  ON "etoro_connect_cash_accounts" ("user_id");

ALTER TABLE "etoro_connect_cash_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "etoro_connect_cash_accounts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "etoro_connect_cash_accounts_select" ON "etoro_connect_cash_accounts"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "etoro_connect_cash_accounts_insert" ON "etoro_connect_cash_accounts"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "etoro_connect_cash_accounts_update" ON "etoro_connect_cash_accounts"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "etoro_connect_cash_accounts_delete" ON "etoro_connect_cash_accounts"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "etoro_connect_cash_accounts" TO captain_app;
  END IF;
END $$;
