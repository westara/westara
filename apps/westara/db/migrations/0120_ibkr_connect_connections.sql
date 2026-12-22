-- Native IBKR Flex Web Service on bank_portfolio accounts.
-- Flex token encrypted at rest (enc:v1:). Not AIS. Not MCP.

CREATE TABLE IF NOT EXISTS "ibkr_connect_connections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "ibkr_account_id" text NOT NULL,
  "token_encrypted" text NOT NULL,
  "query_id" text NOT NULL,
  "account_last4" text NOT NULL,
  "token_expires_at" timestamptz,
  "status" text NOT NULL DEFAULT 'active',
  "history_cursor_min_date" date,
  "last_synced_at" timestamptz,
  "last_error" text,
  "last_imported" integer,
  "last_skip_options" integer,
  "last_skip_futures" integer,
  "last_skip_shorts" integer,
  "last_skip_unmapped" integer,
  "open_qty_gap" boolean NOT NULL DEFAULT false,
  "sync_lease_until" timestamptz,
  "sync_lease_token" text,
  "last_sync_run_id" text,
  "last_sync_duration_ms" integer,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "ibkr_connect_connections_status_check"
    CHECK ("status" IN ('active', 'error', 'disconnected')),
  CONSTRAINT "ibkr_connect_connections_token_enc_prefix"
    CHECK ("token_encrypted" LIKE 'enc:v1:%')
);

CREATE UNIQUE INDEX IF NOT EXISTS "ibkr_connect_connections_account_uidx"
  ON "ibkr_connect_connections" ("account_id");

CREATE UNIQUE INDEX IF NOT EXISTS "ibkr_connect_connections_user_ibkr_uidx"
  ON "ibkr_connect_connections" ("user_id", "ibkr_account_id");

CREATE INDEX IF NOT EXISTS "ibkr_connect_connections_user_status_idx"
  ON "ibkr_connect_connections" ("user_id", "status");

CREATE INDEX IF NOT EXISTS "ibkr_connect_connections_sync_idx"
  ON "ibkr_connect_connections" ("status", "last_synced_at")
  WHERE "status" IN ('active', 'error');

ALTER TABLE "ibkr_connect_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ibkr_connect_connections" FORCE ROW LEVEL SECURITY;

CREATE POLICY "ibkr_connect_connections_select" ON "ibkr_connect_connections"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ibkr_connect_connections_insert" ON "ibkr_connect_connections"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ibkr_connect_connections_update" ON "ibkr_connect_connections"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ibkr_connect_connections_delete" ON "ibkr_connect_connections"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE TABLE IF NOT EXISTS "ibkr_connect_cash_accounts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "connection_id" uuid NOT NULL REFERENCES "ibkr_connect_connections"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "currency" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "ibkr_connect_cash_accounts_connection_ccy_uidx"
  ON "ibkr_connect_cash_accounts" ("connection_id", "currency");

CREATE UNIQUE INDEX IF NOT EXISTS "ibkr_connect_cash_accounts_account_uidx"
  ON "ibkr_connect_cash_accounts" ("account_id");

CREATE INDEX IF NOT EXISTS "ibkr_connect_cash_accounts_user_idx"
  ON "ibkr_connect_cash_accounts" ("user_id");

ALTER TABLE "ibkr_connect_cash_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ibkr_connect_cash_accounts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "ibkr_connect_cash_accounts_select" ON "ibkr_connect_cash_accounts"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ibkr_connect_cash_accounts_insert" ON "ibkr_connect_cash_accounts"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ibkr_connect_cash_accounts_update" ON "ibkr_connect_cash_accounts"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ibkr_connect_cash_accounts_delete" ON "ibkr_connect_cash_accounts"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ibkr_connect_connections" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ibkr_connect_cash_accounts" TO captain_app;
  END IF;
END $$;
