-- Account bank identity for cash (and optional portfolio) matching.
-- Enables CAMT/AIS import soft-match by IBAN and calm multi-account display.

ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "iban" text,
  ADD COLUMN IF NOT EXISTS "iban_last4" text,
  ADD COLUMN IF NOT EXISTS "institution_name" text;

CREATE INDEX IF NOT EXISTS "accounts_user_iban_idx"
  ON "accounts" ("user_id", "iban")
  WHERE "iban" IS NOT NULL;
