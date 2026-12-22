ALTER TABLE "budget_entries" DROP CONSTRAINT IF EXISTS "budget_entries_entry_kind_check";--> statement-breakpoint
ALTER TABLE "budget_entries" DROP CONSTRAINT IF EXISTS "budget_entries_recurrence_check";--> statement-breakpoint
UPDATE "budget_entries" SET "entry_kind" = 'fixed' WHERE "entry_kind" = 'recurring' AND "category" IN (
  'Rent', 'Utilities', 'Childcare & School', 'Debt Repayment', 'Donations', 'Health & Medical',
  'Salary — Full-time', 'Salary — Part-time', 'Dividends & Interest', 'Child Benefit'
);--> statement-breakpoint
UPDATE "budget_entries" SET "entry_kind" = 'variable' WHERE "entry_kind" = 'recurring';--> statement-breakpoint
UPDATE "budget_entries" SET "recurrence" = '' WHERE "entry_kind" IN ('variable', 'one_time');--> statement-breakpoint
ALTER TABLE "budget_entries" ADD CONSTRAINT "budget_entries_entry_kind_check" CHECK ("entry_kind" IN ('fixed', 'variable', 'one_time'));--> statement-breakpoint
ALTER TABLE "budget_entries" ADD CONSTRAINT "budget_entries_recurrence_check" CHECK (
  ("entry_kind" IN ('variable', 'one_time') AND "recurrence" = '')
  OR ("entry_kind" = 'fixed' AND "recurrence" IN ('monthly', 'quarterly', 'half_yearly', 'yearly'))
);