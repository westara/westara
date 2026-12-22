ALTER TABLE "budget_entries" ADD COLUMN "entry_kind" text DEFAULT 'recurring' NOT NULL;--> statement-breakpoint
ALTER TABLE "budget_entries" ADD CONSTRAINT "budget_entries_entry_kind_check" CHECK ("entry_kind" IN ('recurring', 'one_time'));--> statement-breakpoint
UPDATE "budget_entries" SET "category" = 'Childcare & School' WHERE "category" IN ('Kindergarten/School', 'Kindergarten / School');--> statement-breakpoint
UPDATE "budget_entries" SET "category" = 'Transport' WHERE "category" IN ('Transport/Fuel/Insurance', 'Transport / Fuel / Insurance');--> statement-breakpoint
UPDATE "budget_entries" SET "category" = 'Health & Medical' WHERE "category" IN ('Health/Insurance', 'Health / Insurance');--> statement-breakpoint
UPDATE "budget_entries" SET "category" = 'Debt Repayment' WHERE "category" = 'Debt repayment';--> statement-breakpoint
UPDATE "budget_entries" SET "category" = 'Miscellaneous' WHERE "category" = 'Misc';--> statement-breakpoint
UPDATE "budget_entries" SET "entry_kind" = 'one_time' WHERE "category" = 'Gifts & Events';--> statement-breakpoint
ALTER TABLE "budget_entries" DROP CONSTRAINT "budget_entries_user_id_year_month_category_unique";--> statement-breakpoint
ALTER TABLE "budget_entries" ADD CONSTRAINT "budget_entries_user_year_month_category_kind_unique" UNIQUE("user_id","year","month","category","entry_kind");