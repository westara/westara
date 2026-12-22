-- Optional Then: display payee rename on Autopilot rules.
-- bank_payee freezes the original bank counterpart+memo when a rule rewrites the title.
ALTER TABLE "budget_rules" ADD COLUMN "display_payee" text;
--> statement-breakpoint
ALTER TABLE "budget_transactions" ADD COLUMN "bank_payee" text;
