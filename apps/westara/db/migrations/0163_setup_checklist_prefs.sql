-- Einrichten dismiss and finish live on the captain, so phone and desktop agree.
-- Timestamps and step ids only. No names, amounts, or account numbers.
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "setup_dismissed_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "setup_completion_seen_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "setup_core_completed_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "setup_card_seen_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "setup_reopen_count" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "setup_cta_steps" jsonb DEFAULT '[]'::jsonb NOT NULL;
