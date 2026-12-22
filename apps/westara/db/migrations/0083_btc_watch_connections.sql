-- Bitcoin watch-only (zpub) connections for btc_wallet accounts.
-- Extended public keys encrypted at rest. Bitcoin mainnet only — no altcoins.

CREATE TABLE IF NOT EXISTS "btc_watch_connections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "xpub_encrypted" text NOT NULL,
  "xpub_fingerprint" text NOT NULL,
  "script_type" text NOT NULL DEFAULT 'p2wpkh',
  "account_index" integer NOT NULL DEFAULT 0,
  "gap_limit" integer NOT NULL DEFAULT 20,
  "indexer_type" text NOT NULL DEFAULT 'platform',
  "indexer_url_encrypted" text,
  "indexer_display_host" text,
  "status" text NOT NULL DEFAULT 'active',
  "last_synced_at" timestamptz,
  "last_error" text,
  "highest_receive_index" integer NOT NULL DEFAULT -1,
  "highest_change_index" integer NOT NULL DEFAULT -1,
  "balance_sats" bigint NOT NULL DEFAULT 0,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "btc_watch_connections_script_type_check"
    CHECK ("script_type" IN ('p2wpkh', 'p2sh-p2wpkh', 'p2pkh')),
  CONSTRAINT "btc_watch_connections_indexer_type_check"
    CHECK ("indexer_type" IN ('platform', 'esplora')),
  CONSTRAINT "btc_watch_connections_status_check"
    CHECK ("status" IN ('active', 'error', 'disconnected'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "btc_watch_connections_account_uidx"
  ON "btc_watch_connections" ("account_id");

CREATE INDEX IF NOT EXISTS "btc_watch_connections_user_status_idx"
  ON "btc_watch_connections" ("user_id", "status");

CREATE INDEX IF NOT EXISTS "btc_watch_connections_sync_idx"
  ON "btc_watch_connections" ("status", "last_synced_at")
  WHERE "status" = 'active';

ALTER TABLE "btc_watch_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "btc_watch_connections" FORCE ROW LEVEL SECURITY;

CREATE POLICY "btc_watch_connections_select" ON "btc_watch_connections"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "btc_watch_connections_insert" ON "btc_watch_connections"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "btc_watch_connections_update" ON "btc_watch_connections"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "btc_watch_connections_delete" ON "btc_watch_connections"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "btc_watch_connections" TO captain_app;
  END IF;
END $$;
