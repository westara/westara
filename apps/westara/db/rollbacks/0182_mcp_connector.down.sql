-- Rollback for 0182_mcp_connector (manual; never run by the migrator).

DROP TABLE IF EXISTS "mcp_audit_log";
DROP TABLE IF EXISTS "mcp_oauth_tokens";
DROP TABLE IF EXISTS "mcp_oauth_grants";
DROP TABLE IF EXISTS "mcp_oauth_clients";
