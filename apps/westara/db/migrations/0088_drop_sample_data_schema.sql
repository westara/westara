-- Phase C: drop Beispieldaten residual schema (product path already removed).
-- user_settings sample-data columns + platform_onboarding_settings table.

ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "onboarding_sample_data_active";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "onboarding_sample_data_cleared_at";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN IF EXISTS "onboarding_sample_data_scope";--> statement-breakpoint
DROP TABLE IF EXISTS "platform_onboarding_settings";
