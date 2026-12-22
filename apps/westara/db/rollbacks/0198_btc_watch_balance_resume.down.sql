-- Roll back 0198_btc_watch_balance_resume. Drops the in-progress UTXO sum only.

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_balance_scan_sats_check";

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_balance_scan_change_cursor_check";

ALTER TABLE "btc_watch_connections"
  DROP CONSTRAINT IF EXISTS "btc_watch_connections_balance_scan_receive_cursor_check";

ALTER TABLE "btc_watch_connections"
  DROP COLUMN IF EXISTS "balance_scan_sats";

ALTER TABLE "btc_watch_connections"
  DROP COLUMN IF EXISTS "balance_scan_change_cursor";

ALTER TABLE "btc_watch_connections"
  DROP COLUMN IF EXISTS "balance_scan_receive_cursor";
