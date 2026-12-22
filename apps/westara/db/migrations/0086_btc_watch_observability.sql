-- Enterprise observability for Bitcoin watch-only sync.
-- Distributed lease (multi-instance) + last successful sync metrics (no secrets).

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "sync_lease_until" timestamptz;

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "sync_lease_token" text;

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "last_success_synced_at" timestamptz;

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "last_sync_run_id" text;

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "last_sync_duration_ms" integer;

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "last_sync_imported" integer;

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "last_sync_addresses" integer;

CREATE INDEX IF NOT EXISTS "btc_watch_connections_lease_idx"
  ON "btc_watch_connections" ("sync_lease_until")
  WHERE "sync_lease_until" IS NOT NULL;
