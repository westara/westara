-- Rollback for 0187_mcp_client_redirects (manual; never run by the migrator).
--
-- No-op on production. The pre-0187 redirect_uris for grok-bot and cursor
-- equal the arrays 0187 writes, so this puts those values back and leaves
-- both live connectors working. grok stays untouched.
--
-- This file does not deny redirects. Deny-all is not a rollback:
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
