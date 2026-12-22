-- Roll back 0193_support_tickets_purge_after. Drops the horizon and its indexes.

DROP INDEX IF EXISTS "support_tickets_purge_after_idx";
DROP INDEX IF EXISTS "support_tickets_waiting_activity_idx";
ALTER TABLE "support_tickets" DROP COLUMN IF EXISTS "purge_after";
