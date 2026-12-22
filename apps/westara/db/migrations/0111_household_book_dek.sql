-- Per-household book DEK wrap (envelope). KEK is BOOK_SECRETS_KEY, not
-- INTEGRATION_SECRETS_KEY. Column is nullable until the first sealed field.

ALTER TABLE "households"
  ADD COLUMN IF NOT EXISTS "book_dek_wrapped" text;
