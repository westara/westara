-- Rollback for 0181_referral_reward_months (manual; never run by the migrator).
-- Drops exactly the table 0181 added. Also remove the journal entry
-- idx 181 / drizzle.__drizzle_migrations row before re-applying.
DROP TABLE IF EXISTS "referral_reward_months";
