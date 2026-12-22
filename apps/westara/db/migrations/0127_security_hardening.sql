-- Household members: no self-insert into an arbitrary household.
-- Owner/admin insert stays via household_admin_ids() (includes owned households).
-- Invite accept uses the service/owner pool.

DROP POLICY IF EXISTS "crud-public-policy-insert" ON "household_members";
CREATE POLICY "crud-public-policy-insert" ON "household_members" AS PERMISSIVE
  FOR INSERT TO public
  WITH CHECK (
    "household_members"."household_id" IN (SELECT captain.household_admin_ids())
  );

ALTER TABLE "household_contracts" FORCE ROW LEVEL SECURITY;

-- captain_app is the runtime pooler role. Auth.js still needs users / sessions
-- / accounts_auth / verification_tokens. Staff, platform, and TOTP are
-- service/owner only.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    IF to_regclass('public.staff_roles') IS NOT NULL THEN
      REVOKE ALL ON TABLE "staff_roles" FROM captain_app;
    END IF;
    IF to_regclass('public.staff_mfa') IS NOT NULL THEN
      REVOKE ALL ON TABLE "staff_mfa" FROM captain_app;
    END IF;
    IF to_regclass('public.staff_mfa_recovery_codes') IS NOT NULL THEN
      REVOKE ALL ON TABLE "staff_mfa_recovery_codes" FROM captain_app;
    END IF;
    IF to_regclass('public.staff_sso_links') IS NOT NULL THEN
      REVOKE ALL ON TABLE "staff_sso_links" FROM captain_app;
    END IF;
    IF to_regclass('public.platform_ai_settings') IS NOT NULL THEN
      REVOKE ALL ON TABLE "platform_ai_settings" FROM captain_app;
    END IF;
    IF to_regclass('public.platform_budget_settings') IS NOT NULL THEN
      REVOKE ALL ON TABLE "platform_budget_settings" FROM captain_app;
    END IF;
    IF to_regclass('public.platform_onboarding_settings') IS NOT NULL THEN
      REVOKE ALL ON TABLE "platform_onboarding_settings" FROM captain_app;
    END IF;
    IF to_regclass('public.platform_runtime_settings') IS NOT NULL THEN
      REVOKE ALL ON TABLE "platform_runtime_settings" FROM captain_app;
    END IF;
    IF to_regclass('public.platform_activation_settings') IS NOT NULL THEN
      REVOKE ALL ON TABLE "platform_activation_settings" FROM captain_app;
    END IF;
    IF to_regclass('public.platform_legal_operator') IS NOT NULL THEN
      REVOKE ALL ON TABLE "platform_legal_operator" FROM captain_app;
    END IF;
    IF to_regclass('public.captain_totp') IS NOT NULL THEN
      REVOKE ALL ON TABLE "captain_totp" FROM captain_app;
    END IF;
    IF to_regclass('public.captain_totp_recovery_codes') IS NOT NULL THEN
      REVOKE ALL ON TABLE "captain_totp_recovery_codes" FROM captain_app;
    END IF;
  END IF;
END $$;
