-- Go-to-market commercial catalog: offers (plan presentation + Stripe SKUs)
-- and campaigns (time-boxed marketing experiments). Ops-managed; no RLS
-- (service / owner connection only — same pattern as staff_roles).

CREATE TABLE IF NOT EXISTS "billing_offers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "name" text NOT NULL,
  "plan_id" text NOT NULL,
  "interval" text NOT NULL DEFAULT 'both',
  "stripe_price_id_monthly" text,
  "stripe_price_id_yearly" text,
  "display_price_en" text,
  "display_price_de" text,
  "benefit_line_en" text,
  "benefit_line_de" text,
  "cta_label_en" text,
  "cta_label_de" text,
  "badge" text,
  "trial_days_override" integer,
  "visibility" text NOT NULL DEFAULT 'public',
  "status" text NOT NULL DEFAULT 'draft',
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "published_at" timestamp with time zone,
  "published_by" uuid,
  CONSTRAINT "billing_offers_slug_unique" UNIQUE ("slug"),
  CONSTRAINT "billing_offers_plan_id_check" CHECK ("plan_id" IN ('saas_pro', 'saas_family')),
  CONSTRAINT "billing_offers_interval_check" CHECK ("interval" IN ('month', 'year', 'both')),
  CONSTRAINT "billing_offers_visibility_check" CHECK ("visibility" IN ('public', 'logged_in', 'ops_only')),
  CONSTRAINT "billing_offers_status_check" CHECK ("status" IN ('draft', 'live', 'archived')),
  CONSTRAINT "billing_offers_badge_check" CHECK (
    "badge" IS NULL OR "badge" IN ('recommended', 'early_access', 'save')
  ),
  CONSTRAINT "billing_offers_trial_days_check" CHECK (
    "trial_days_override" IS NULL OR ("trial_days_override" >= 0 AND "trial_days_override" <= 90)
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_offers_status_idx" ON "billing_offers" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_offers_plan_idx" ON "billing_offers" USING btree ("plan_id");
--> statement-breakpoint
ALTER TABLE "billing_offers" ADD CONSTRAINT "billing_offers_published_by_users_id_fk"
  FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "billing_campaigns" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "name" text NOT NULL,
  "hypothesis" text,
  "starts_at" timestamp with time zone,
  "ends_at" timestamp with time zone,
  "offer_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "surfaces" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "audience" text NOT NULL DEFAULT 'all',
  "utm_campaign" text,
  "promo_code" text,
  "stripe_coupon_id" text,
  "success_metric" text,
  "status" text NOT NULL DEFAULT 'draft',
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "published_at" timestamp with time zone,
  "published_by" uuid,
  CONSTRAINT "billing_campaigns_slug_unique" UNIQUE ("slug"),
  CONSTRAINT "billing_campaigns_audience_check" CHECK (
    "audience" IN ('all', 'free', 'trial', 'solo_only', 'household_without_partner')
  ),
  CONSTRAINT "billing_campaigns_status_check" CHECK (
    "status" IN ('draft', 'scheduled', 'live', 'ended', 'archived')
  ),
  CONSTRAINT "billing_campaigns_window_check" CHECK (
    "starts_at" IS NULL OR "ends_at" IS NULL OR "ends_at" >= "starts_at"
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_campaigns_status_idx" ON "billing_campaigns" USING btree ("status");
--> statement-breakpoint
ALTER TABLE "billing_campaigns" ADD CONSTRAINT "billing_campaigns_published_by_users_id_fk"
  FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
