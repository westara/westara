CREATE TABLE "user_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"topic" text NOT NULL,
	"body" text NOT NULL,
	"sentiment" text NOT NULL,
	"page_url" text,
	"screenshot_data" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_feedback_topic_check" CHECK ("topic" IN ('general', 'bug', 'feature', 'ux', 'budget', 'fleet', 'import', 'ai', 'other')),
	CONSTRAINT "user_feedback_body_check" CHECK (char_length(trim("body")) > 0),
	CONSTRAINT "user_feedback_sentiment_check" CHECK ("sentiment" IN (E'\uD83D\uDE0A', E'\uD83D\uDE42', E'\uD83D\uDE10', E'\uD83D\uDE41', E'\uD83D\uDE22')),
	CONSTRAINT "user_feedback_page_url_check" CHECK ("page_url" IS NULL OR char_length("page_url") <= 2048),
	CONSTRAINT "user_feedback_screenshot_data_check" CHECK ("screenshot_data" IS NULL OR char_length("screenshot_data") <= 3000000)
);
--> statement-breakpoint
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "user_feedback_user_created_idx" ON "user_feedback" USING btree ("user_id","created_at" DESC);
--> statement-breakpoint
CREATE INDEX "user_feedback_topic_created_idx" ON "user_feedback" USING btree ("topic","created_at" DESC);
--> statement-breakpoint
ALTER TABLE "user_feedback" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "user_feedback" AS PERMISSIVE FOR SELECT TO public USING ("user_feedback"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "user_feedback" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("user_feedback"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "user_feedback" AS PERMISSIVE FOR UPDATE TO public USING ("user_feedback"."user_id" = (select captain.uid())) WITH CHECK ("user_feedback"."user_id" = (select captain.uid()));
--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "user_feedback" AS PERMISSIVE FOR DELETE TO public USING ("user_feedback"."user_id" = (select captain.uid()));