-- Store pre-Trennen AIS status so undo does not flip expired/error to linked.

ALTER TABLE "bank_ais_connections"
  ADD COLUMN IF NOT EXISTS "disconnect_restore_status" text;
