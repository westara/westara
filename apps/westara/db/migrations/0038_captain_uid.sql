-- Neon installs auth.uid() (JWT) — cannot replace. Tenant session uses captain.uid().
CREATE SCHEMA IF NOT EXISTS captain;--> statement-breakpoint
CREATE OR REPLACE FUNCTION captain.uid() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid $$;--> statement-breakpoint
GRANT USAGE ON SCHEMA captain TO PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION captain.uid() TO PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION captain.uid() TO captain_app;--> statement-breakpoint

CREATE OR REPLACE FUNCTION captain.household_ids_for_user() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, captain
  AS $$
    SELECT id FROM households WHERE owner_id = captain.uid()
    UNION
    SELECT household_id FROM household_members WHERE user_id = captain.uid()
  $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION captain.household_admin_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, captain
  AS $$
    SELECT id FROM households WHERE owner_id = captain.uid()
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = captain.uid() AND role IN ('owner', 'admin')
  $$;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION captain.household_ids_for_user() TO captain_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION captain.household_admin_ids() TO captain_app;--> statement-breakpoint

DROP POLICY IF EXISTS "crud-public-policy-select" ON "profiles";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "profiles" AS PERMISSIVE FOR SELECT TO public USING ("profiles"."id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "profiles";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "profiles" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("profiles"."id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "profiles";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "profiles" AS PERMISSIVE FOR UPDATE TO public USING ("profiles"."id" = (select captain.uid())) WITH CHECK ("profiles"."id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "profiles";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "profiles" AS PERMISSIVE FOR DELETE TO public USING ("profiles"."id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "user_settings";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "user_settings" AS PERMISSIVE FOR SELECT TO public USING ("user_settings"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "user_settings";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "user_settings" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("user_settings"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "user_settings";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "user_settings" AS PERMISSIVE FOR UPDATE TO public USING ("user_settings"."user_id" = (select captain.uid())) WITH CHECK ("user_settings"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "user_settings";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "user_settings" AS PERMISSIVE FOR DELETE TO public USING ("user_settings"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "accounts";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "accounts" AS PERMISSIVE FOR SELECT TO public USING ("accounts"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "accounts";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "accounts" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("accounts"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "accounts";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "accounts" AS PERMISSIVE FOR UPDATE TO public USING ("accounts"."user_id" = (select captain.uid())) WITH CHECK ("accounts"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "accounts";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "accounts" AS PERMISSIVE FOR DELETE TO public USING ("accounts"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "ai_conversations";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "ai_conversations" AS PERMISSIVE FOR SELECT TO public USING ("ai_conversations"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "ai_conversations";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "ai_conversations" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("ai_conversations"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "ai_conversations";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "ai_conversations" AS PERMISSIVE FOR UPDATE TO public USING ("ai_conversations"."user_id" = (select captain.uid())) WITH CHECK ("ai_conversations"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "ai_conversations";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "ai_conversations" AS PERMISSIVE FOR DELETE TO public USING ("ai_conversations"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "alerts";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "alerts" AS PERMISSIVE FOR SELECT TO public USING ("alerts"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "alerts";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "alerts" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("alerts"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "alerts";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "alerts" AS PERMISSIVE FOR UPDATE TO public USING ("alerts"."user_id" = (select captain.uid())) WITH CHECK ("alerts"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "alerts";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "alerts" AS PERMISSIVE FOR DELETE TO public USING ("alerts"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "audit_log";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "audit_log" AS PERMISSIVE FOR SELECT TO public USING ("audit_log"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "audit_log";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "audit_log" AS PERMISSIVE FOR INSERT TO public WITH CHECK (("audit_log"."user_id" is null) or ("audit_log"."user_id" = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "audit_log";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "audit_log" AS PERMISSIVE FOR UPDATE TO public USING (("audit_log"."user_id" is null) or ("audit_log"."user_id" = (select captain.uid()))) WITH CHECK (("audit_log"."user_id" is null) or ("audit_log"."user_id" = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "audit_log";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "audit_log" AS PERMISSIVE FOR DELETE TO public USING (("audit_log"."user_id" is null) or ("audit_log"."user_id" = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "aum_snapshots";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "aum_snapshots" AS PERMISSIVE FOR SELECT TO public USING ("aum_snapshots"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "aum_snapshots";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "aum_snapshots" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("aum_snapshots"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "aum_snapshots";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "aum_snapshots" AS PERMISSIVE FOR UPDATE TO public USING ("aum_snapshots"."user_id" = (select captain.uid())) WITH CHECK ("aum_snapshots"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "aum_snapshots";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "aum_snapshots" AS PERMISSIVE FOR DELETE TO public USING ("aum_snapshots"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "budget_entries";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "budget_entries" AS PERMISSIVE FOR SELECT TO public USING ("budget_entries"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "budget_entries";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "budget_entries" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("budget_entries"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "budget_entries";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "budget_entries" AS PERMISSIVE FOR UPDATE TO public USING ("budget_entries"."user_id" = (select captain.uid())) WITH CHECK ("budget_entries"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "budget_entries";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "budget_entries" AS PERMISSIVE FOR DELETE TO public USING ("budget_entries"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "closed_positions_legacy";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "closed_positions_legacy" AS PERMISSIVE FOR SELECT TO public USING ("closed_positions_legacy"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "closed_positions_legacy";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "closed_positions_legacy" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("closed_positions_legacy"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "closed_positions_legacy";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "closed_positions_legacy" AS PERMISSIVE FOR UPDATE TO public USING ("closed_positions_legacy"."user_id" = (select captain.uid())) WITH CHECK ("closed_positions_legacy"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "closed_positions_legacy";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "closed_positions_legacy" AS PERMISSIVE FOR DELETE TO public USING ("closed_positions_legacy"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "dividends_legacy";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "dividends_legacy" AS PERMISSIVE FOR SELECT TO public USING ("dividends_legacy"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "dividends_legacy";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "dividends_legacy" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("dividends_legacy"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "dividends_legacy";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "dividends_legacy" AS PERMISSIVE FOR UPDATE TO public USING ("dividends_legacy"."user_id" = (select captain.uid())) WITH CHECK ("dividends_legacy"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "dividends_legacy";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "dividends_legacy" AS PERMISSIVE FOR DELETE TO public USING ("dividends_legacy"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "holdings";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "holdings" AS PERMISSIVE FOR SELECT TO public USING ("holdings"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "holdings";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "holdings" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("holdings"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "holdings";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "holdings" AS PERMISSIVE FOR UPDATE TO public USING ("holdings"."user_id" = (select captain.uid())) WITH CHECK ("holdings"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "holdings";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "holdings" AS PERMISSIVE FOR DELETE TO public USING ("holdings"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "household_members";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "household_members" AS PERMISSIVE FOR SELECT TO public USING (
  "household_members"."household_id" IN (SELECT captain.household_ids_for_user())
);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "household_members";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_members" AS PERMISSIVE FOR INSERT TO public WITH CHECK (
  "household_members"."user_id" = (select captain.uid())
  OR "household_members"."household_id" IN (SELECT captain.household_admin_ids())
);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "household_members";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_members" AS PERMISSIVE FOR UPDATE TO public USING (
  "household_members"."household_id" IN (SELECT captain.household_admin_ids())
) WITH CHECK (
  "household_members"."household_id" IN (SELECT captain.household_admin_ids())
);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "household_members";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_members" AS PERMISSIVE FOR DELETE TO public USING (
  "household_members"."user_id" = (select captain.uid())
  OR "household_members"."household_id" IN (SELECT captain.household_admin_ids())
);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "households";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "households" AS PERMISSIVE FOR SELECT TO public USING (
  "households"."owner_id" = (select captain.uid())
  OR "households"."id" IN (SELECT captain.household_ids_for_user())
);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "households";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "households" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("households"."owner_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "households";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "households" AS PERMISSIVE FOR UPDATE TO public USING ("households"."owner_id" = (select captain.uid())) WITH CHECK ("households"."owner_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "households";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "households" AS PERMISSIVE FOR DELETE TO public USING ("households"."owner_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "import_jobs";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "import_jobs" AS PERMISSIVE FOR SELECT TO public USING ("import_jobs"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "import_jobs";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "import_jobs" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("import_jobs"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "import_jobs";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "import_jobs" AS PERMISSIVE FOR UPDATE TO public USING ("import_jobs"."user_id" = (select captain.uid())) WITH CHECK ("import_jobs"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "import_jobs";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "import_jobs" AS PERMISSIVE FOR DELETE TO public USING ("import_jobs"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "momentum_signals";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "momentum_signals" AS PERMISSIVE FOR SELECT TO public USING ("momentum_signals"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "momentum_signals";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "momentum_signals" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("momentum_signals"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "momentum_signals";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "momentum_signals" AS PERMISSIVE FOR UPDATE TO public USING ("momentum_signals"."user_id" = (select captain.uid())) WITH CHECK ("momentum_signals"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "momentum_signals";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "momentum_signals" AS PERMISSIVE FOR DELETE TO public USING ("momentum_signals"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "price_cache";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "price_cache" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "price_cache";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "price_cache" AS PERMISSIVE FOR INSERT TO public WITH CHECK (false);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "price_cache";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "price_cache" AS PERMISSIVE FOR UPDATE TO public USING (false) WITH CHECK (false);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "price_cache";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "price_cache" AS PERMISSIVE FOR DELETE TO public USING (false);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "price_history";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "price_history" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "price_history";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "price_history" AS PERMISSIVE FOR INSERT TO public WITH CHECK (false);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "price_history";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "price_history" AS PERMISSIVE FOR UPDATE TO public USING (false) WITH CHECK (false);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "price_history";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "price_history" AS PERMISSIVE FOR DELETE TO public USING (false);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "securities";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "securities" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "securities";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "securities" AS PERMISSIVE FOR INSERT TO public WITH CHECK (false);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "securities";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "securities" AS PERMISSIVE FOR UPDATE TO public USING (false) WITH CHECK (false);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "securities";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "securities" AS PERMISSIVE FOR DELETE TO public USING (false);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "transactions";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "transactions" AS PERMISSIVE FOR SELECT TO public USING ("transactions"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "transactions";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "transactions" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("transactions"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "transactions";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "transactions" AS PERMISSIVE FOR UPDATE TO public USING ("transactions"."user_id" = (select captain.uid())) WITH CHECK ("transactions"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "transactions";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "transactions" AS PERMISSIVE FOR DELETE TO public USING ("transactions"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "watchlist";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "watchlist" AS PERMISSIVE FOR SELECT TO public USING ("watchlist"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "watchlist";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "watchlist" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("watchlist"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "watchlist";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "watchlist" AS PERMISSIVE FOR UPDATE TO public USING ("watchlist"."user_id" = (select captain.uid())) WITH CHECK ("watchlist"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "watchlist";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "watchlist" AS PERMISSIVE FOR DELETE TO public USING ("watchlist"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "year_end_aum";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "year_end_aum" AS PERMISSIVE FOR SELECT TO public USING ("year_end_aum"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "year_end_aum";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "year_end_aum" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("year_end_aum"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "year_end_aum";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "year_end_aum" AS PERMISSIVE FOR UPDATE TO public USING ("year_end_aum"."user_id" = (select captain.uid())) WITH CHECK ("year_end_aum"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "year_end_aum";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "year_end_aum" AS PERMISSIVE FOR DELETE TO public USING ("year_end_aum"."user_id" = (select captain.uid()));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "fx_rates";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "fx_rates" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "household_billing";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "household_billing" AS PERMISSIVE FOR SELECT TO public USING ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "household_billing";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_billing" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "household_billing";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_billing" AS PERMISSIVE FOR UPDATE TO public USING ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid()))) WITH CHECK ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "household_billing";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_billing" AS PERMISSIVE FOR DELETE TO public USING ("household_billing"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "household_entitlement_overrides";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "household_entitlement_overrides" AS PERMISSIVE FOR SELECT TO public USING ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "household_entitlement_overrides";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_entitlement_overrides" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "household_entitlement_overrides";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_entitlement_overrides" AS PERMISSIVE FOR UPDATE TO public USING ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid()))) WITH CHECK ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "household_entitlement_overrides";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_entitlement_overrides" AS PERMISSIVE FOR DELETE TO public USING ("household_entitlement_overrides"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "household_invites";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "household_invites" AS PERMISSIVE FOR SELECT TO public USING (
  "household_invites"."household_id" IN (SELECT captain.household_admin_ids())
);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "household_invites";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_invites" AS PERMISSIVE FOR INSERT TO public WITH CHECK (
  "household_invites"."household_id" IN (SELECT captain.household_admin_ids())
);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "household_invites";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_invites" AS PERMISSIVE FOR UPDATE TO public USING (
  "household_invites"."household_id" IN (SELECT captain.household_admin_ids())
) WITH CHECK (
  "household_invites"."household_id" IN (SELECT captain.household_admin_ids())
);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "household_invites";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_invites" AS PERMISSIVE FOR DELETE TO public USING (
  "household_invites"."household_id" IN (SELECT captain.household_admin_ids())
);--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-select" ON "billing_donation_events";--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "billing_donation_events" AS PERMISSIVE FOR SELECT TO public USING ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "billing_donation_events";--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "billing_donation_events" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "billing_donation_events";--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "billing_donation_events" AS PERMISSIVE FOR UPDATE TO public USING ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid()))) WITH CHECK ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "billing_donation_events";--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "billing_donation_events" AS PERMISSIVE FOR DELETE TO public USING ("billing_donation_events"."household_id" IN (SELECT id FROM households WHERE owner_id = (select captain.uid())));--> statement-breakpoint

