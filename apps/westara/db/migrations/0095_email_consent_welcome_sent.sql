-- One-shot welcome after notes DOI. Null until the first notes mail sends.

ALTER TABLE "email_consent"
  ADD COLUMN IF NOT EXISTS "welcome_sent_at" timestamptz;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_consent_welcome_sent_idx"
  ON "email_consent" ("channel", "welcome_sent_at")
  WHERE "welcome_sent_at" IS NOT NULL;
