-- Allowlist the callbacks grok-bot and cursor send.
--
-- grok stays '{}': its callback is not published yet.
-- http://localhost:8787/callback stays on cursor in production. It is the
-- local Cursor MCP callback. The match is exact only.
-- Idempotent: a second run sets the same arrays. No new clients.
-- No other columns.
--
-- Journal: 0186_mcp_connector_captain_app (idx 186) and
-- 0187_mcp_client_redirects (idx 187). See team migrations ledger.
--
-- Rollback (manual, service role): db/rollbacks/0187_mcp_client_redirects.down.sql
-- That rollback is a no-op: it writes these same pre-0187 values.
-- Deny-all is not a rollback:
-- db/rollbacks/0187_mcp_client_redirects.KILL-SWITCH-deny-all.sql

UPDATE "mcp_oauth_clients"
SET "redirect_uris" = ARRAY[
	'https://grok.com/connectors-oauth-exchange-code/',
	'https://www.cursor.com/agents/mcp/oauth/callback'
]::text[]
WHERE "client_id" = 'grok-bot';

UPDATE "mcp_oauth_clients"
SET "redirect_uris" = ARRAY[
	'cursor://anysphere.cursor-mcp/oauth/callback',
	'http://localhost:8787/callback'
]::text[]
WHERE "client_id" = 'cursor';
