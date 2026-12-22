-- Tighten 0185: oauth tables are service role only, as 0182 stated.
--
-- captain_app never reads or writes mcp_oauth_clients, mcp_oauth_grants,
-- or mcp_oauth_tokens. Those stay on the owner pool.
--
-- mcp_audit_log keeps SELECT for listMcpAuditForUser (withUserDb). Inserts
-- run as the owner (recordMcpAudit, rate limit, retention), so captain_app
-- does not need the identity sequence. FORCE RLS is already on; the policy
-- lets a tenant session read its own rows.
--
-- Journal: 0186_mcp_connector_captain_app (idx 186) and
-- 0187_mcp_client_redirects (idx 187). This repo has no migrations ledger
-- doc, so both are claimed in this journal comment and in 0187.
--
-- Rollback (manual, service role): db/rollbacks/0186_mcp_connector_captain_app.down.sql

DO $$
DECLARE
  audit_seq regclass;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "mcp_oauth_clients" FROM captain_app;
    REVOKE ALL ON TABLE "mcp_oauth_grants" FROM captain_app;
    REVOKE ALL ON TABLE "mcp_oauth_tokens" FROM captain_app;
    REVOKE ALL ON TABLE "mcp_audit_log" FROM captain_app;
    GRANT SELECT ON TABLE "mcp_audit_log" TO captain_app;
    audit_seq := pg_get_serial_sequence('public.mcp_audit_log', 'id')::regclass;
    IF audit_seq IS NOT NULL THEN
      EXECUTE format(
        'REVOKE ALL ON SEQUENCE %s FROM captain_app',
        audit_seq
      );
    END IF;
  END IF;
END $$;

CREATE POLICY "mcp_audit_log_select" ON "mcp_audit_log"
  FOR SELECT TO public
  USING ("user_id" = current_setting('app.current_user_id', true)::uuid);
