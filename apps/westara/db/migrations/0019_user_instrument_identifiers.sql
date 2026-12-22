ALTER TABLE "user_instruments" ADD COLUMN IF NOT EXISTS "isin" text;
ALTER TABLE "user_instruments" ADD COLUMN IF NOT EXISTS "wkn" text;

CREATE INDEX IF NOT EXISTS "user_instruments_user_isin_idx"
  ON "user_instruments" ("user_id", "isin")
  WHERE "isin" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "user_instruments_user_wkn_idx"
  ON "user_instruments" ("user_id", "wkn")
  WHERE "wkn" IS NOT NULL;