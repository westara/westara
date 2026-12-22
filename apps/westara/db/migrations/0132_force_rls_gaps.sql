-- Create migrations that only ENABLE'd row-level security.
-- captain_app already obeys ENABLE. FORCE covers an owner session that is not BYPASSRLS.
-- Idempotent. neondb_owner still bypasses RLS.

ALTER TABLE "ai_insights_cache" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_btcpay_invoices" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_donation_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_rules" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_transactions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fx_rates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "household_billing" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "household_entitlement_overrides" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_feedback" FORCE ROW LEVEL SECURITY;
