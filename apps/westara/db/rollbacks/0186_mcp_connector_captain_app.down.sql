-- Rollback for 0186_mcp_connector_captain_app (manual; never run by the migrator).
-- Restores the 0185 grants, including the audit identity sequence.

DROP POLICY IF EXISTS "mcp_audit_log_select" ON "mcp_audit_log";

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
