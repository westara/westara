-- Phase 3 ops support signals: explicit last activity + onboarding step persistence.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_seen_at" timestamp with time zone;
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "onboarding_last_step" text;