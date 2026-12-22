-- Optional picture on a savings goal. Null draws no mark.
ALTER TABLE "savings_goals"
  ADD COLUMN IF NOT EXISTS "kind" text;
--> statement-breakpoint
ALTER TABLE "savings_goals"
  DROP CONSTRAINT IF EXISTS "savings_goals_kind";
--> statement-breakpoint
ALTER TABLE "savings_goals"
  ADD CONSTRAINT "savings_goals_kind"
  CHECK (
    "kind" IS NULL
    OR "kind" IN ('holiday', 'home', 'reserve', 'purchase')
  );
