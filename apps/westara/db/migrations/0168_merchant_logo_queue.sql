-- Cleaned company label and how often it was asked.
-- Pin and reject stick. The booking line is not stored.

ALTER TABLE "merchant_logo_names"
  ADD COLUMN IF NOT EXISTS "label" text,
  ADD COLUMN IF NOT EXISTS "hit_count" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "verdict" text DEFAULT 'open' NOT NULL;

ALTER TABLE "merchant_logo_names"
  DROP CONSTRAINT IF EXISTS "merchant_logo_names_pair_check";

ALTER TABLE "merchant_logo_names"
  DROP CONSTRAINT IF EXISTS "merchant_logo_names_verdict_check";

ALTER TABLE "merchant_logo_names"
  ADD CONSTRAINT "merchant_logo_names_verdict_check"
  CHECK ("verdict" IN ('open', 'pinned', 'rejected'));

ALTER TABLE "merchant_logo_names"
  DROP CONSTRAINT IF EXISTS "merchant_logo_names_label_check";

ALTER TABLE "merchant_logo_names"
  ADD CONSTRAINT "merchant_logo_names_label_check"
  CHECK (
    "label" IS NULL
    OR (
      char_length("label") BETWEEN 2 AND 80
      AND "label" ~ '^[a-z0-9][a-z0-9. -]*$'
    )
  );

ALTER TABLE "merchant_logo_names"
  DROP CONSTRAINT IF EXISTS "merchant_logo_names_hit_count_check";

ALTER TABLE "merchant_logo_names"
  ADD CONSTRAINT "merchant_logo_names_hit_count_check"
  CHECK ("hit_count" >= 0);

ALTER TABLE "merchant_logo_names"
  ADD CONSTRAINT "merchant_logo_names_pair_check"
  CHECK (
    ("verdict" = 'pinned' AND "domain" IS NOT NULL)
    OR "verdict" = 'rejected'
    OR ("verdict" = 'open' AND "status" = 'ready' AND "domain" IS NOT NULL)
    OR ("verdict" = 'open' AND "status" = 'missing' AND "domain" IS NULL)
  );

CREATE INDEX IF NOT EXISTS "merchant_logo_names_queue_idx"
  ON "merchant_logo_names" ("hit_count" DESC)
  WHERE "label" IS NOT NULL;
