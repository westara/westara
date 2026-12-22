-- Force RLS on tenant-owned tables (table owner must pass policies too).
-- Run as Neon owner via DATABASE_URL_UNPOOLED. Pair with a non-owner app role in production:
--   CREATE ROLE captain_app LOGIN PASSWORD '...';
--   GRANT USAGE ON SCHEMA public, auth TO captain_app;
--   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO captain_app;
--   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO captain_app;
--   SET DATABASE_URL to captain_app connection string (not neondb_owner).

ALTER TABLE "profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_conversations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "alerts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_log" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "aum_snapshots" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_entries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "closed_positions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dividends" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "holdings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "household_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "households" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "import_jobs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "momentum_signals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "price_cache" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "price_history" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "securities" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transactions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "watchlist" FORCE ROW LEVEL SECURITY;