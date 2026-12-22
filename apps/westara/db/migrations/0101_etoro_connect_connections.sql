-- Native eToro Read-key connections on bank_portfolio accounts.
-- Personal keys encrypted at rest (enc:v1:). Not an AIS provider.

CREATE TABLE IF NOT EXISTS "etoro_connect_connections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "real_cid" text NOT NULL,
  "api_key_encrypted" text NOT NULL,
  "user_key_encrypted" text NOT NULL,
  "display_username" text,
  "cid_last4" text NOT NULL,
  "status" text NOT NULL DEFAULT 'active',
  "history_cursor_min_date" date,
  "last_synced_at" timestamptz,
  "last_error" text,
  "last_imported" integer,
  "last_skip_cfd" integer,
  "last_skip_copy" integer,
  "last_skip_leverage" integer,
  "last_skip_unmapped" integer,
  "open_qty_gap" boolean NOT NULL DEFAULT false,
  "sync_lease_until" timestamptz,
  "sync_lease_token" text,
  "last_sync_run_id" text,
  "last_sync_duration_ms" integer,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "etoro_connect_connections_status_check"
    CHECK ("status" IN ('active', 'error', 'disconnected')),
  CONSTRAINT "etoro_connect_connections_api_key_enc_prefix"
    CHECK ("api_key_encrypted" LIKE 'enc:v1:%'),
  CONSTRAINT "etoro_connect_connections_user_key_enc_prefix"
    CHECK ("user_key_encrypted" LIKE 'enc:v1:%')
);

CREATE UNIQUE INDEX IF NOT EXISTS "etoro_connect_connections_account_uidx"
  ON "etoro_connect_connections" ("account_id");

CREATE UNIQUE INDEX IF NOT EXISTS "etoro_connect_connections_user_cid_uidx"
  ON "etoro_connect_connections" ("user_id", "real_cid");

CREATE INDEX IF NOT EXISTS "etoro_connect_connections_user_status_idx"
  ON "etoro_connect_connections" ("user_id", "status");

CREATE INDEX IF NOT EXISTS "etoro_connect_connections_sync_idx"
  ON "etoro_connect_connections" ("status", "last_synced_at")
  WHERE "status" IN ('active', 'error');

ALTER TABLE "etoro_connect_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "etoro_connect_connections" FORCE ROW LEVEL SECURITY;

CREATE POLICY "etoro_connect_connections_select" ON "etoro_connect_connections"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "etoro_connect_connections_insert" ON "etoro_connect_connections"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "etoro_connect_connections_update" ON "etoro_connect_connections"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "etoro_connect_connections_delete" ON "etoro_connect_connections"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "etoro_connect_connections" TO captain_app;
  END IF;
END $$;
