-- WealthAPI broker-rail connections on bank_portfolio accounts.
-- Refresh token encrypted at rest (enc:v1:). Not an AIS provider.

CREATE TABLE IF NOT EXISTS "wealthapi_connect_connections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "vendor_user_id" text NOT NULL,
  "refresh_encrypted" text NOT NULL,
  "vendor_bank_connection_id" text,
  "pending_webform_id" text,
  "bank_slug" text NOT NULL,
  "brand_label" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "history_cursor_min_date" date,
  "last_synced_at" timestamptz,
  "last_error" text,
  "last_imported" integer,
  "last_skip_unmapped" integer,
  "open_qty_gap" boolean NOT NULL DEFAULT false,
  "sync_lease_until" timestamptz,
  "sync_lease_token" text,
  "last_sync_run_id" text,
  "last_sync_duration_ms" integer,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "wealthapi_connect_connections_status_check"
    CHECK ("status" IN ('pending', 'active', 'error', 'disconnected')),
  CONSTRAINT "wealthapi_connect_connections_refresh_enc_prefix"
    CHECK ("refresh_encrypted" LIKE 'enc:v1:%')
);

CREATE UNIQUE INDEX IF NOT EXISTS "wealthapi_connect_connections_account_uidx"
  ON "wealthapi_connect_connections" ("account_id");

CREATE UNIQUE INDEX IF NOT EXISTS "wealthapi_connect_connections_user_vendor_bank_uidx"
  ON "wealthapi_connect_connections" ("user_id", "vendor_bank_connection_id")
  WHERE "vendor_bank_connection_id" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "wealthapi_connect_connections_user_status_idx"
  ON "wealthapi_connect_connections" ("user_id", "status");

CREATE INDEX IF NOT EXISTS "wealthapi_connect_connections_sync_idx"
  ON "wealthapi_connect_connections" ("status", "last_synced_at")
  WHERE "status" IN ('active', 'error');

ALTER TABLE "wealthapi_connect_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wealthapi_connect_connections" FORCE ROW LEVEL SECURITY;

CREATE POLICY "wealthapi_connect_connections_select" ON "wealthapi_connect_connections"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "wealthapi_connect_connections_insert" ON "wealthapi_connect_connections"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "wealthapi_connect_connections_update" ON "wealthapi_connect_connections"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "wealthapi_connect_connections_delete" ON "wealthapi_connect_connections"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE TABLE IF NOT EXISTS "wealthapi_connect_cash_accounts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "connection_id" uuid NOT NULL REFERENCES "wealthapi_connect_connections"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "vendor_account_id" text NOT NULL,
  "currency" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "wealthapi_connect_cash_accounts_connection_vendor_uidx"
  ON "wealthapi_connect_cash_accounts" ("connection_id", "vendor_account_id");

CREATE UNIQUE INDEX IF NOT EXISTS "wealthapi_connect_cash_accounts_account_uidx"
  ON "wealthapi_connect_cash_accounts" ("account_id");

CREATE INDEX IF NOT EXISTS "wealthapi_connect_cash_accounts_user_idx"
  ON "wealthapi_connect_cash_accounts" ("user_id");

ALTER TABLE "wealthapi_connect_cash_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wealthapi_connect_cash_accounts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "wealthapi_connect_cash_accounts_select" ON "wealthapi_connect_cash_accounts"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "wealthapi_connect_cash_accounts_insert" ON "wealthapi_connect_cash_accounts"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "wealthapi_connect_cash_accounts_update" ON "wealthapi_connect_cash_accounts"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "wealthapi_connect_cash_accounts_delete" ON "wealthapi_connect_cash_accounts"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "wealthapi_connect_connections" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "wealthapi_connect_cash_accounts" TO captain_app;
  END IF;
END $$;
