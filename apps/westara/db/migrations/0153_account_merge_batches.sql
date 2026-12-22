-- Account merge undo window (30 days). The dropped account stays deactivated
-- until restore or purge. Payloads are row JSON. No credential columns.
-- Forbidden for Ops radar.

CREATE TABLE IF NOT EXISTS "account_merge_batches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "keep_account_id" uuid NOT NULL,
  "drop_account_snapshot" jsonb NOT NULL,
  "moved_ids" uuid[] NOT NULL DEFAULT '{}',
  "dropped_rows" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "carried_fields" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "repointed_refs" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "restore_until" timestamptz NOT NULL,
  "restored_at" timestamptz,
  "purged_at" timestamptz
);

CREATE INDEX IF NOT EXISTS "account_merge_batches_user_created_idx"
  ON "account_merge_batches" ("user_id", "created_at");

CREATE INDEX IF NOT EXISTS "account_merge_batches_restore_due_idx"
  ON "account_merge_batches" ("restore_until")
  WHERE "purged_at" IS NULL AND "restored_at" IS NULL;

ALTER TABLE "account_merge_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "account_merge_batches" FORCE ROW LEVEL SECURITY;

CREATE POLICY "account_merge_batches_select" ON "account_merge_batches"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "account_merge_batches_insert" ON "account_merge_batches"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "account_merge_batches_update" ON "account_merge_batches"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "account_merge_batches_delete" ON "account_merge_batches"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "account_merge_batches" TO captain_app;
  END IF;
END $$;
