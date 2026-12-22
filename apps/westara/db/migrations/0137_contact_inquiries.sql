-- Public website contact form. Service/owner connection only.
-- No captain_app access: these rows are not tenant data.

CREATE TABLE "contact_inquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locale" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"topic" text NOT NULL,
	"where_id" text,
	"plan_id" text,
	"message" text NOT NULL,
	"screenshot_data" text,
	"status" text DEFAULT 'new' NOT NULL,
	"internal_note" text,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"ip_hash" text,
	"user_agent" text,
	"confirmation_sent_at" timestamp with time zone,
	"replies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "contact_inquiries_locale_check" CHECK ("locale" IN ('de', 'en', 'ru')),
	CONSTRAINT "contact_inquiries_name_check" CHECK (char_length(trim("name")) > 0 AND char_length("name") <= 120),
	CONSTRAINT "contact_inquiries_email_check" CHECK (char_length(trim("email")) > 3 AND char_length("email") <= 320),
	CONSTRAINT "contact_inquiries_topic_check" CHECK ("topic" IN ('question', 'bug', 'billing', 'privacy')),
	CONSTRAINT "contact_inquiries_where_check" CHECK ("where_id" IS NULL OR "where_id" IN ('signup', 'import', 'bank', 'overview')),
	CONSTRAINT "contact_inquiries_plan_check" CHECK ("plan_id" IS NULL OR "plan_id" IN ('free', 'solo', 'family', 'unknown')),
	CONSTRAINT "contact_inquiries_message_check" CHECK (char_length(trim("message")) > 0 AND char_length("message") <= 8000),
	CONSTRAINT "contact_inquiries_screenshot_check" CHECK ("screenshot_data" IS NULL OR char_length("screenshot_data") <= 3000000),
	CONSTRAINT "contact_inquiries_status_check" CHECK ("status" IN ('new', 'triaged', 'resolved', 'wont_fix')),
	CONSTRAINT "contact_inquiries_note_check" CHECK ("internal_note" IS NULL OR char_length("internal_note") <= 5000),
	CONSTRAINT "contact_inquiries_ip_hash_check" CHECK ("ip_hash" IS NULL OR char_length("ip_hash") = 64),
	CONSTRAINT "contact_inquiries_user_agent_check" CHECK ("user_agent" IS NULL OR char_length("user_agent") <= 300)
);
--> statement-breakpoint
ALTER TABLE "contact_inquiries" ADD CONSTRAINT "contact_inquiries_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "contact_inquiries_status_created_idx" ON "contact_inquiries" USING btree ("status","created_at" DESC);
--> statement-breakpoint
CREATE INDEX "contact_inquiries_email_created_idx" ON "contact_inquiries" USING btree ("email","created_at" DESC);
--> statement-breakpoint
CREATE INDEX "contact_inquiries_ip_created_idx" ON "contact_inquiries" USING btree ("ip_hash","created_at" DESC);
--> statement-breakpoint
ALTER TABLE "contact_inquiries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contact_inquiries" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "contact_inquiries" FROM captain_app;
  END IF;
END $$;
