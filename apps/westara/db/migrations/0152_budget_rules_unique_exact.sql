-- 0152: widen the exact unique key for budget_rules to include category + amount band.
-- 0151's narrow (user,flow,normalized_pattern) key incorrectly superseded legitimate
-- siblings that differ only in category or amount_min/amount_max (null=open band).
-- Step 1: in each exact 6-tuple group, restore the oldest row to active only if the
-- entire group was superseded (an active row keeps the group stable).
-- Then drop the old narrow index and create the wider partial unique index.
-- Uses NULLS NOT DISTINCT (Postgres 15+). No RLS/policy, no DELETE, runs in tx.
-- Idempotent; construction guarantees uniqueness.
-- Order matters: the old narrow index must be dropped BEFORE restoring rows,
-- otherwise a restored sibling violates it. Drizzle runs this in one
-- transaction and DROP INDEX locks the table, so no write sees the gap.

DROP INDEX IF EXISTS "budget_rules_user_flow_normalized_pattern_uidx";
--> statement-breakpoint
UPDATE "budget_rules"
SET "superseded" = false
WHERE "id" IN (
  WITH ranked AS (
    SELECT
      "id",
      row_number() OVER (
        PARTITION BY "user_id", "flow", "normalized_pattern", "category", "amount_min", "amount_max"
        ORDER BY "superseded" ASC, "created_at" ASC, "id" ASC
      ) AS rn
    FROM "budget_rules"
    WHERE "normalized_pattern" IS NOT NULL
      AND char_length("normalized_pattern") > 0
  )
  SELECT "id" FROM ranked WHERE rn = 1
)
AND "superseded" = true;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "budget_rules_user_flow_pattern_exact_uidx"
  ON "budget_rules" ("user_id", "flow", "normalized_pattern", "category", "amount_min", "amount_max")
  NULLS NOT DISTINCT
  WHERE "superseded" = false
    AND "normalized_pattern" IS NOT NULL
    AND char_length("normalized_pattern") > 0;
