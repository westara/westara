-- Optional product notes (education / news) consent.
-- Separate from Radar alert_email and transactional auth mail.
-- Only status = confirmed may receive notes (double opt-in).

CREATE TABLE IF NOT EXISTS "email_consent" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "channel" text NOT NULL DEFAULT 'product_notes',
  "status" text NOT NULL DEFAULT 'none',
  "consent_version" text NOT NULL,
  "locale" text,
  "source" text,
  "opted_in_at" timestamptz,
  "confirmed_at" timestamptz,
  "withdrawn_at" timestamptz,
  "prompt_dismissed_at" timestamptz,
  "email_at_consent" text,
  "confirm_token_hash" text,
  "confirm_token_expires_at" timestamptz,
  "unsubscribe_token_hash" text,
  "ip_hash" text,
  "user_agent" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "email_consent_channel_check"
    CHECK ("channel" IN ('product_notes')),
  CONSTRAINT "email_consent_status_check"
    CHECK ("status" IN ('none', 'pending', 'confirmed', 'withdrawn')),
  CONSTRAINT "email_consent_source_check"
    CHECK (
      "source" IS NULL
      OR "source" IN (
        'signup',
        'onboarding',
        'profile',
        'unsubscribe',
        'email_change'
      )
    )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "email_consent_user_channel_uidx"
  ON "email_consent" ("user_id", "channel");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "email_consent_confirm_token_uidx"
  ON "email_consent" ("confirm_token_hash")
  WHERE "confirm_token_hash" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "email_consent_unsub_token_uidx"
  ON "email_consent" ("unsubscribe_token_hash")
  WHERE "unsubscribe_token_hash" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_consent_status_idx"
  ON "email_consent" ("channel", "status");
--> statement-breakpoint
ALTER TABLE "email_consent" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "email_consent" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "email_consent_select" ON "email_consent"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "email_consent_insert" ON "email_consent"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "email_consent_update" ON "email_consent"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "email_consent_delete" ON "email_consent"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "email_consent" TO captain_app;
  END IF;
END $$;
