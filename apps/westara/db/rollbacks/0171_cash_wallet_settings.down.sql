-- Rollback for 0171_cash_wallet_settings (manual; never run by the migrator).
-- Drops exactly the columns 0171 added. Also remove the journal entry
-- idx 171 / drizzle.__drizzle_migrations row before re-applying.
ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "cash_wallet_auto_create";
ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "cash_auto_category";
ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "cash_mirror_giro_deposits";
ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "net_worth_view_groups";
