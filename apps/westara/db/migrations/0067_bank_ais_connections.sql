-- Open Banking AIS connections (GoCardless Bank Account Data pilot).
-- No bank credentials stored — only provider requisition / account IDs.
-- Tokens for the platform API use env secrets; end-user access is via requisition.

CREATE TABLE IF NOT EXISTS "bank_ais_connections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "account_id" uuid REFERENCES "accounts"("id") ON DELETE SET NULL,
  "provider" text NOT NULL DEFAULT 'gocardless',
  "institution_id" text NOT NULL,
  "institution_name" text,
  "requisition_id" text NOT NULL,
  "provider_account_id" text,
  "iban_masked" text,
  "status" text NOT NULL DEFAULT 'pending',
  "access_expires_at" timestamptz,
  "last_synced_at" timestamptz,
  "last_error" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "bank_ais_connections_provider_check"
    CHECK ("provider" IN ('gocardless')),
  CONSTRAINT "bank_ais_connections_status_check"
    CHECK ("status" IN ('pending', 'linked', 'expired', 'error', 'revoked'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "bank_ais_connections_user_requisition_uidx"
  ON "bank_ais_connections" ("user_id", "requisition_id");

CREATE INDEX IF NOT EXISTS "bank_ais_connections_user_status_idx"
  ON "bank_ais_connections" ("user_id", "status");

CREATE INDEX IF NOT EXISTS "bank_ais_connections_sync_idx"
  ON "bank_ais_connections" ("status", "last_synced_at")
  WHERE "status" = 'linked';

ALTER TABLE "bank_ais_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_ais_connections" FORCE ROW LEVEL SECURITY;

CREATE POLICY "bank_ais_connections_select" ON "bank_ais_connections"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "bank_ais_connections_insert" ON "bank_ais_connections"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "bank_ais_connections_update" ON "bank_ais_connections"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "bank_ais_connections_delete" ON "bank_ais_connections"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
