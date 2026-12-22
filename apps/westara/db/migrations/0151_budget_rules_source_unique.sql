-- Budget rule provenance + uniqueness on normalized payee pattern.
-- Safest dedupe: mark later twins superseded=true (never DELETE user data),
-- then create a partial UNIQUE index that only covers active rows.
-- Tenant key is user_id (ledger owner); there is no household_id on budget_rules.
-- Applying migrations on prod Neon runs this file. Do not edit it after apply.

ALTER TABLE "budget_rules"
  ADD COLUMN IF NOT EXISTS "source" text;
--> statement-breakpoint
ALTER TABLE "budget_rules"
  ADD COLUMN IF NOT EXISTS "normalized_pattern" text;
--> statement-breakpoint
ALTER TABLE "budget_rules"
  ADD COLUMN IF NOT EXISTS "superseded" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'budget_rules_source_check'
  ) THEN
    ALTER TABLE "budget_rules"
      ADD CONSTRAINT "budget_rules_source_check"
      CHECK (
        "source" IS NULL
        OR "source" IN (
          'user',
          'starter',
          'ai_ask',
          'suggestion',
          'import',
          'merken'
        )
      );
  END IF;
END $$;
--> statement-breakpoint
-- Approximate fold for legacy rows (app writes the full normalizeRulePattern
-- on every create/update). Empty needles stay NULL so they skip the unique index.
UPDATE "budget_rules"
SET "normalized_pattern" = NULLIF(
  left(
    lower(btrim(regexp_replace(coalesce("payee_contains", ''), '\s+', ' ', 'g'))),
    64
  ),
  ''
)
WHERE "normalized_pattern" IS NULL;
--> statement-breakpoint
-- Keep the oldest twin active; later exact key matches are marked superseded.
WITH ranked AS (
  SELECT
    "id",
    row_number() OVER (
      PARTITION BY "user_id", "flow", "normalized_pattern"
      ORDER BY "created_at" ASC, "id" ASC
    ) AS rn
  FROM "budget_rules"
  WHERE "normalized_pattern" IS NOT NULL
    AND char_length("normalized_pattern") > 0
    AND "superseded" = false
)
UPDATE "budget_rules" AS br
SET "superseded" = true
FROM ranked AS r
WHERE br."id" = r."id"
  AND r.rn > 1;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "budget_rules_user_flow_normalized_pattern_uidx"
  ON "budget_rules" ("user_id", "flow", "normalized_pattern")
  WHERE "superseded" = false
    AND "normalized_pattern" IS NOT NULL
    AND char_length("normalized_pattern") > 0;
