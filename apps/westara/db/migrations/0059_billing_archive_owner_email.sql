ALTER TABLE "household_billing_archive" ADD COLUMN "owner_email" text;
--> statement-breakpoint
UPDATE "household_billing_archive" AS hba
SET "owner_email" = u.email
FROM "users" AS u
WHERE hba.owner_id = u.id AND hba.owner_email IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "household_billing_archive_household_reason_uidx" ON "household_billing_archive" USING btree ("household_id", "archive_reason");
--> statement-breakpoint
CREATE UNIQUE INDEX "billing_donation_events_archive_source_event_uidx" ON "billing_donation_events_archive" USING btree ("source_event_id");
--> statement-breakpoint
CREATE INDEX "household_billing_archive_owner_email_idx" ON "household_billing_archive" USING btree ("owner_email");