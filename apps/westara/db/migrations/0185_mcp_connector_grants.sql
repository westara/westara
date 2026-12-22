-- Grant the runtime role on the MCP tables.
--
-- 0182 revoked captain_app. The app role then fails with
-- "permission denied for table mcp_audit_log" (and the same on the
-- oauth tables). households keeps SELECT, INSERT, UPDATE, DELETE;
-- these tables get the same privileges. The identity sequence on
-- mcp_audit_log needs USAGE, SELECT so an insert can draw the id.
--
-- Rollback (manual, service role): db/rollbacks/0185_mcp_connector_grants.down.sql

DO $$
DECLARE
  audit_seq regclass;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "mcp_oauth_clients" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "mcp_oauth_grants" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "mcp_oauth_tokens" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "mcp_audit_log" TO captain_app;
    audit_seq := pg_get_serial_sequence('public.mcp_audit_log', 'id')::regclass;
    IF audit_seq IS NOT NULL THEN
      EXECUTE format(
        'GRANT USAGE, SELECT ON SEQUENCE %s TO captain_app',
        audit_seq
      );
    END IF;
  END IF;
END $$;
