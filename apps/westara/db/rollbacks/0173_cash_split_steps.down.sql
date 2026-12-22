-- Rollback for 0173_cash_split_steps (manual; never run by the migrator).
-- Drops exactly the column. Splits stay as they are; undo then treats every
-- split as one step (whole split undone, as on main). Also remove the journal
-- entry idx 173 / drizzle.__drizzle_migrations row before re-applying.
ALTER TABLE "budget_transactions" DROP COLUMN IF EXISTS "cash_split_steps";
