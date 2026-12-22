-- Sample/demo onboarding seed is being phased out.
-- Align DB default + existing platform row with product code defaults (off).
-- Ops can re-enable via Cockpit → Onboarding seeds.

ALTER TABLE "platform_onboarding_settings"
  ALTER COLUMN "demo_seed_enabled" SET DEFAULT false;

UPDATE "platform_onboarding_settings"
SET
  "demo_seed_enabled" = false,
  "updated_at" = now()
WHERE "id" = 'default'
  AND "demo_seed_enabled" = true;
