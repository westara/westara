ALTER TABLE "user_feedback" ADD COLUMN "status" text DEFAULT 'new' NOT NULL;
--> statement-breakpoint
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_status_check" CHECK ("status" IN ('new', 'triaged', 'resolved', 'wont_fix'));
--> statement-breakpoint
ALTER TABLE "user_feedback" ADD COLUMN "internal_note" text;
--> statement-breakpoint
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_internal_note_check" CHECK ("internal_note" IS NULL OR char_length("internal_note") <= 5000);
--> statement-breakpoint
ALTER TABLE "user_feedback" ADD COLUMN "resolved_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "user_feedback" ADD COLUMN "resolved_by" uuid;
--> statement-breakpoint
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_resolved_by_profiles_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "user_feedback_status_created_idx" ON "user_feedback" USING btree ("status","created_at" DESC);