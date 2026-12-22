-- New account types. Drizzle runs every pending file in one transaction, and
-- Postgres will not use a new enum label until that transaction commits.
-- COMMIT here so 0134 can assign loan and membership. The migrator's own
-- COMMIT then finds no open transaction, which Postgres accepts.

ALTER TYPE "public"."account_type" ADD VALUE IF NOT EXISTS 'loan';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE IF NOT EXISTS 'membership';--> statement-breakpoint
COMMIT;
