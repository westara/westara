-- Rollback for 0175_cash_deposit_ref_uidx (manual; never run by the migrator).
-- Drops exactly the partial unique index. Booking stays single per deposit via
-- the Giro row lock in budget-cash-deposit.ts. Also remove the journal entry
-- idx 175 / drizzle.__drizzle_migrations row before re-applying.
DROP INDEX IF EXISTS "transactions_user_cash_deposit_ref_uidx";
