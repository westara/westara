-- Dark-theme glyph for the same public merchant logo.
-- Null means the dark file has not been fetched yet. Light bytes stay in body_base64.
-- One row per domain. Every captain reads it. Owner writes.
ALTER TABLE "merchant_logo_cache"
  ADD COLUMN IF NOT EXISTS "body_dark_base64" text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'merchant_logo_cache_body_dark_check'
  ) THEN
    ALTER TABLE "merchant_logo_cache"
      ADD CONSTRAINT "merchant_logo_cache_body_dark_check"
      CHECK (
        "body_dark_base64" IS NULL
        OR char_length("body_dark_base64") <= 90000
      );
  END IF;
END $$;
