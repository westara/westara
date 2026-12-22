-- Revive platform_onboarding_settings for starter-account seed policy.
-- Sample/demo budget seed stays gone (0088). This table is starter shells only.
-- Owner connection only (withOwnerDb). No secrets.
-- Default off: new tenants get an empty Accounts hub unless Ops turns seeding on.

CREATE TABLE IF NOT EXISTS "platform_onboarding_settings" (
  "id" text PRIMARY KEY DEFAULT 'default',
  "starter_shells" text NOT NULL DEFAULT 'off',
  "match_focus" boolean NOT NULL DEFAULT true,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  CONSTRAINT "platform_onboarding_settings_starter_shells_check"
    CHECK ("starter_shells" IN ('off', 'minimal', 'role_pack'))
);

INSERT INTO "platform_onboarding_settings" ("id", "starter_shells", "match_focus")
VALUES ('default', 'off', true)
ON CONFLICT ("id") DO NOTHING;
