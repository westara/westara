-- Platform onboarding policy (Ops-configurable).
-- Owner connection only (withOwnerDb). No secrets.
-- Structural seeds (starter account shells) always run; demo budget/watchlist is optional.

CREATE TABLE IF NOT EXISTS "platform_onboarding_settings" (
  "id" text PRIMARY KEY DEFAULT 'default',
  "demo_seed_enabled" boolean NOT NULL DEFAULT true,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL
);

INSERT INTO "platform_onboarding_settings" ("id", "demo_seed_enabled")
VALUES ('default', true)
ON CONFLICT ("id") DO NOTHING;
