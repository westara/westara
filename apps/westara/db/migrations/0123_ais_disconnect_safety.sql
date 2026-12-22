-- AIS Trennen undo window + 30-day wipe archive.
-- Vendor DELETE is delayed; wipe is a separate typed confirm.

ALTER TABLE "bank_ais_connections"
  ADD COLUMN IF NOT EXISTS "disconnect_scheduled_at" timestamptz;

CREATE INDEX IF NOT EXISTS "bank_ais_connections_disconnect_due_idx"
  ON "bank_ais_connections" ("disconnect_scheduled_at")
  WHERE "disconnect_scheduled_at" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "ais_import_wipe_batches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "origin_connection_id" uuid,
  "vendor_connection_id" text,
  "provider" text NOT NULL DEFAULT 'finapi',
  "account_ids" uuid[] NOT NULL DEFAULT '{}',
  "cash_count" integer NOT NULL DEFAULT 0,
  "logbook_count" integer NOT NULL DEFAULT 0,
  "cash_payload" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "logbook_payload" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "restore_until" timestamptz NOT NULL,
  "restored_at" timestamptz,
  "purged_at" timestamptz
);

CREATE INDEX IF NOT EXISTS "ais_import_wipe_batches_user_created_idx"
  ON "ais_import_wipe_batches" ("user_id", "created_at");

ALTER TABLE "ais_import_wipe_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ais_import_wipe_batches" FORCE ROW LEVEL SECURITY;

CREATE POLICY "ais_import_wipe_batches_select" ON "ais_import_wipe_batches"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ais_import_wipe_batches_insert" ON "ais_import_wipe_batches"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ais_import_wipe_batches_update" ON "ais_import_wipe_batches"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ais_import_wipe_batches_delete" ON "ais_import_wipe_batches"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ais_import_wipe_batches" TO captain_app;
  END IF;
END $$;
