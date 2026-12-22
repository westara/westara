-- Live-connect Ops knobs (AIS + broker APIs). Secrets stay in env.
-- Per-provider newConnects + sync; env hard-off still wins.

ALTER TABLE "platform_runtime_settings"
  ADD COLUMN IF NOT EXISTS "connectors" jsonb NOT NULL DEFAULT '{}'::jsonb;
