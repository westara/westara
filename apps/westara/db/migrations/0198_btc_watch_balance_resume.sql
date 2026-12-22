-- Resume a watch-only UTXO balance pass after a transport failure.
-- The stored sats are confirmed coins already counted in this pass, not the
-- published balance. Datenexport keeps omitting scan machinery.

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "balance_scan_receive_cursor" integer NOT NULL DEFAULT 0;

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "balance_scan_change_cursor" integer NOT NULL DEFAULT 0;

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "balance_scan_sats" bigint NOT NULL DEFAULT 0;

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_balance_scan_receive_cursor_check";

ALTER TABLE "btc_watch_connections"
  ADD CONSTRAINT "btc_watch_connections_balance_scan_receive_cursor_check"
  CHECK ("balance_scan_receive_cursor" >= 0);

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_balance_scan_change_cursor_check";

ALTER TABLE "btc_watch_connections"
  ADD CONSTRAINT "btc_watch_connections_balance_scan_change_cursor_check"
  CHECK ("balance_scan_change_cursor" >= 0);

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_balance_scan_sats_check";

ALTER TABLE "btc_watch_connections"
  ADD CONSTRAINT "btc_watch_connections_balance_scan_sats_check"
  CHECK ("balance_scan_sats" >= 0);
