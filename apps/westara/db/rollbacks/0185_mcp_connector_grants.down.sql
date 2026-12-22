-- Rollback for 0185_mcp_connector_grants (manual; never run by the migrator).

DO $$
DECLARE
  audit_seq regclass;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "mcp_oauth_clients" FROM captain_app;
    REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "mcp_oauth_grants" FROM captain_app;
    REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "mcp_oauth_tokens" FROM captain_app;
    REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "mcp_audit_log" FROM captain_app;
    audit_seq := pg_get_serial_sequence('public.mcp_audit_log', 'id')::regclass;
    IF audit_seq IS NOT NULL THEN
      EXECUTE format(
        'REVOKE USAGE, SELECT ON SEQUENCE %s FROM captain_app',
        audit_seq
      );
    END IF;
  END IF;
END $$;
