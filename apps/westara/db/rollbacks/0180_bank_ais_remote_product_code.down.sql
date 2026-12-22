-- Rollback for 0180_bank_ais_remote_product_code (manual; never run by the migrator).

ALTER TABLE "bank_ais_connections" DROP COLUMN IF EXISTS "remote_product_code";
