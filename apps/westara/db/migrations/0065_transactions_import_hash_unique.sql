-- Dedupe any pre-existing (user_id, import_hash) collisions (keep earliest row).
WITH ranked AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY user_id, import_hash
      ORDER BY created_at ASC NULLS LAST, id ASC
    ) AS rn
  FROM transactions
  WHERE import_hash IS NOT NULL
)
DELETE FROM transactions t
USING ranked r
WHERE t.id = r.id
  AND r.rn > 1;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "transactions_user_import_hash_uidx"
  ON "transactions" ("user_id", "import_hash")
  WHERE "import_hash" IS NOT NULL;
