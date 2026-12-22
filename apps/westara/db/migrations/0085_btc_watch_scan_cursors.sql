-- Multi-tick sync resume for large wallets (history scan cursors).
-- Balance is only updated when both chains complete a full gap pass.

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "scan_receive_cursor" integer NOT NULL DEFAULT 0;

ALTER TABLE "btc_watch_connections"
  ADD COLUMN IF NOT EXISTS "scan_change_cursor" integer NOT NULL DEFAULT 0;

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_scan_receive_cursor_check";

ALTER TABLE "btc_watch_connections"
  ADD CONSTRAINT "btc_watch_connections_scan_receive_cursor_check"
  CHECK ("scan_receive_cursor" >= 0);

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_scan_change_cursor_check";

ALTER TABLE "btc_watch_connections"
  ADD CONSTRAINT "btc_watch_connections_scan_change_cursor_check"
  CHECK ("scan_change_cursor" >= 0);
