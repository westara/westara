ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "onboarding_sample_data_active" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "onboarding_sample_data_cleared_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "onboarding_intent" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "onboarding_sample_data_scope" text;