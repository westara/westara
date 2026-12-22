-- Rollback for 0179_posthog_deletion_queue (manual; never run by the migrator).
-- Drops exactly the table 0179 added. Also remove the journal entry
-- idx 179 / drizzle.__drizzle_migrations row before re-applying.
DROP TABLE IF EXISTS "posthog_deletion_queue";
