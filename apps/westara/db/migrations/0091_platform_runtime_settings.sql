-- Platform runtime policy (Ops-editable, non-secret).
-- Env remains hard-off + secret home; this table holds product knobs
-- (feature flags, BTCPay commercial, trial days, BTC watch limits).
-- Owner connection only (withOwnerDb).

CREATE TABLE IF NOT EXISTS "platform_runtime_settings" (
  "id" text PRIMARY KEY DEFAULT 'default',
  "flags" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "billing" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "btc_watch" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL
);

INSERT INTO "platform_runtime_settings" ("id")
VALUES ('default')
ON CONFLICT ("id") DO NOTHING;
