-- First-party marketing attribution from public signup (?plan=&source=&ref=&code=).
-- One row per user. Written at register; read at Stripe Checkout. No Stripe live requirement.

CREATE TABLE IF NOT EXISTS "signup_attributions" (
  "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "plan" text,
  "source" text,
  "ref" text,
  "code" text,
  "utm_source" text,
  "utm_medium" text,
  "utm_campaign" text,
  "utm_content" text,
  "utm_term" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "signup_attributions_plan_check"
    CHECK ("plan" IS NULL OR "plan" IN ('free', 'solo', 'family'))
);
--> statement-breakpoint
ALTER TABLE "signup_attributions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "signup_attributions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "signup_attributions_select" ON "signup_attributions"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "signup_attributions_insert" ON "signup_attributions"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "signup_attributions_update" ON "signup_attributions"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "signup_attributions_delete" ON "signup_attributions"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "signup_attributions" TO captain_app;
  END IF;
END $$;
