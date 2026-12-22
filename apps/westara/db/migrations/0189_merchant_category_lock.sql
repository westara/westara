-- Optional spending category on a pinned merchant.
-- Null means the picture has no category lock. A reject cannot keep one.

ALTER TABLE "merchant_logo_names"
  ADD COLUMN IF NOT EXISTS "category" text;

ALTER TABLE "merchant_logo_names"
  DROP CONSTRAINT IF EXISTS "merchant_logo_names_category_check";

ALTER TABLE "merchant_logo_names"
  ADD CONSTRAINT "merchant_logo_names_category_check"
  CHECK (
    "category" IS NULL
    OR (
      "verdict" = 'pinned'
      AND "domain" IS NOT NULL
      AND char_length("category") BETWEEN 2 AND 80
    )
  );
