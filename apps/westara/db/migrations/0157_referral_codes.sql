-- Phase 1 referral: one code per household, signup attribution, no rewards.
-- No name, email, or IP. Service connection writes. captain_app cannot read
-- the referred household id. Counts stay on referral_signup_counts.

CREATE TABLE IF NOT EXISTS "referral_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"disabled_at" timestamp with time zone,
	CONSTRAINT "referral_codes_code_check" CHECK ("code" ~ '^[2-9A-HJKMNP-TV-Z]{8}$')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "referral_attributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_id" uuid NOT NULL,
	"referrer_household_id" uuid NOT NULL,
	"referred_household_id" uuid NOT NULL,
	"signed_up_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "referral_oauth_pending" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"csrf_hash" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_oauth_pending_code_check" CHECK ("code" ~ '^[2-9A-HJKMNP-TV-Z]{8}$'),
	CONSTRAINT "referral_oauth_pending_csrf_check" CHECK ("csrf_hash" IS NULL OR char_length("csrf_hash") = 64)
);
--> statement-breakpoint
ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_code_id_fk" FOREIGN KEY ("code_id") REFERENCES "public"."referral_codes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_referrer_fk" FOREIGN KEY ("referrer_household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_referred_fk" FOREIGN KEY ("referred_household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "referral_codes_household_uidx" ON "referral_codes" ("household_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "referral_codes_code_uidx" ON "referral_codes" ("code");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "referral_attributions_referred_uidx" ON "referral_attributions" ("referred_household_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referral_attributions_referrer_idx" ON "referral_attributions" ("referrer_household_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referral_oauth_pending_csrf_idx" ON "referral_oauth_pending" ("csrf_hash");
--> statement-breakpoint
CREATE OR REPLACE VIEW "referral_signup_counts" AS
SELECT "referrer_household_id" AS "household_id", count(*)::integer AS "signup_count"
FROM "referral_attributions"
GROUP BY "referrer_household_id";
--> statement-breakpoint
ALTER TABLE "referral_codes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "referral_codes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "referral_attributions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "referral_attributions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "referral_oauth_pending" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "referral_oauth_pending" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "referral_codes" FROM captain_app;
    REVOKE ALL ON TABLE "referral_attributions" FROM captain_app;
    REVOKE ALL ON TABLE "referral_oauth_pending" FROM captain_app;
    REVOKE ALL ON TABLE "referral_signup_counts" FROM captain_app;
  END IF;
END $$;
