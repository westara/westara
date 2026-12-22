-- purge_after is the retention horizon after close (12 months).
-- Spam close sets 30 days, and only on that close path.
-- No body purge in this migration. The waiting index serves the 7-day auto-close job.

ALTER TABLE "support_tickets" ADD COLUMN IF NOT EXISTS "purge_after" timestamp with time zone;
--> statement-breakpoint
COMMENT ON COLUMN "support_tickets"."purge_after" IS 'Retention horizon after close (12 months). Spam close uses 30 days.';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_tickets_waiting_activity_idx" ON "support_tickets" USING btree ("last_activity_at") WHERE "status" = 'waiting';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_tickets_purge_after_idx" ON "support_tickets" USING btree ("purge_after") WHERE "purge_after" IS NOT NULL;
