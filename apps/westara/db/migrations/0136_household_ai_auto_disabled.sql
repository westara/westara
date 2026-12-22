-- Per-household Art. 21 objection: stop automatic xAI without a global Platform Grok switch.

ALTER TABLE "households"
  ADD COLUMN IF NOT EXISTS "ai_auto_disabled" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "ai_auto_disabled_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "ai_auto_disabled_by" uuid REFERENCES "profiles"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "ai_auto_disabled_reason" text;
