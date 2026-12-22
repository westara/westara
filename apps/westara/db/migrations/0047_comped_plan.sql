ALTER TABLE "household_billing" ADD COLUMN "comped_until" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "household_billing" ADD COLUMN "comped_note" text;