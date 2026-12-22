-- BanksAPI product code on the AIS remote (GIROKONTO, KREDITKARTE, …).
-- Additive text. Null on existing rows and on finAPI.
-- Rollback: db/rollbacks/0180_bank_ais_remote_product_code.down.sql

ALTER TABLE "bank_ais_connections" ADD COLUMN IF NOT EXISTS "remote_product_code" text;
