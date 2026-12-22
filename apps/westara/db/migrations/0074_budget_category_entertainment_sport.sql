-- Rename built-in expense category Entertainment → Entertainment & Sport.
-- Safe for tenants that already have the new name (merge, then rename leftovers).
-- Companion: LEGACY_CATEGORY_ALIASES.Entertainment in budget-categories-shared.ts

-- 1) Transactions (no category uniqueness constraint)
UPDATE "budget_transactions"
SET "category" = 'Entertainment & Sport'
WHERE "category" = 'Entertainment';--> statement-breakpoint

-- 2) Autopilot rules
UPDATE "budget_rules"
SET "category" = 'Entertainment & Sport'
WHERE "category" = 'Entertainment';--> statement-breakpoint

-- 3) Forecast / rollup entries — fold collisions into the canonical name first
UPDATE "budget_entries" AS target
SET
  "planned" = (COALESCE(target."planned", 0)::numeric + COALESCE(legacy."planned", 0)::numeric),
  "actual" = (COALESCE(target."actual", 0)::numeric + COALESCE(legacy."actual", 0)::numeric),
  "notes" = CASE
    WHEN target."notes" IS NOT NULL AND btrim(target."notes") <> '' THEN target."notes"
    ELSE legacy."notes"
  END,
  "updated_at" = now()
FROM "budget_entries" AS legacy
WHERE
  legacy."category" = 'Entertainment'
  AND target."category" = 'Entertainment & Sport'
  AND legacy."user_id" = target."user_id"
  AND legacy."year" = target."year"
  AND legacy."month" = target."month"
  AND legacy."entry_kind" = target."entry_kind"
  AND legacy."recurrence" = target."recurrence"
  AND legacy."flow" = target."flow"
  AND legacy."id" <> target."id";--> statement-breakpoint

DELETE FROM "budget_entries" AS legacy
USING "budget_entries" AS target
WHERE
  legacy."category" = 'Entertainment'
  AND target."category" = 'Entertainment & Sport'
  AND legacy."user_id" = target."user_id"
  AND legacy."year" = target."year"
  AND legacy."month" = target."month"
  AND legacy."entry_kind" = target."entry_kind"
  AND legacy."recurrence" = target."recurrence"
  AND legacy."flow" = target."flow"
  AND legacy."id" <> target."id";--> statement-breakpoint

UPDATE "budget_entries"
SET
  "category" = 'Entertainment & Sport',
  "updated_at" = now()
WHERE "category" = 'Entertainment';
