ALTER TABLE "budget_entries" ADD COLUMN "flow" text DEFAULT 'expense' NOT NULL;--> statement-breakpoint
ALTER TABLE "budget_entries" ADD CONSTRAINT "budget_entries_flow_check" CHECK ("flow" IN ('income', 'expense'));--> statement-breakpoint
ALTER TABLE "budget_entries" DROP CONSTRAINT "budget_entries_user_period_category_unique";--> statement-breakpoint
ALTER TABLE "budget_entries" ADD CONSTRAINT "budget_entries_user_period_category_flow_unique" UNIQUE("user_id","year","month","category","entry_kind","recurrence","flow");