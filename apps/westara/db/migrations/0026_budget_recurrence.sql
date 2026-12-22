ALTER TABLE "budget_entries" ADD COLUMN "recurrence" text DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
UPDATE "budget_entries" SET "recurrence" = '' WHERE "entry_kind" = 'one_time';--> statement-breakpoint
ALTER TABLE "budget_entries" ADD CONSTRAINT "budget_entries_recurrence_check" CHECK (
  ("entry_kind" = 'one_time' AND "recurrence" = '')
  OR ("entry_kind" = 'recurring' AND "recurrence" IN ('monthly', 'quarterly', 'half_yearly', 'yearly'))
);--> statement-breakpoint
ALTER TABLE "budget_entries" DROP CONSTRAINT "budget_entries_user_year_month_category_kind_unique";--> statement-breakpoint
ALTER TABLE "budget_entries" ADD CONSTRAINT "budget_entries_user_period_category_unique" UNIQUE("user_id","year","month","category","entry_kind","recurrence");