-- Clear undocumented redirect URIs on the prod grok MCP client.
--
-- Two undocumented URIs were stored: one on host app.westara.io and one on
-- 127.0.0.1:6274 (MCP Inspector default port). Origin is likely QA via the
-- Ops allowlist route, which is read-only in production since #95. grok
-- stays '{}' until its callback is published.
--
-- Idempotent. Sets one column on the grok row only. No other rows.
--
-- Journal: 0188_mcp_grok_redirects (idx 188).
--
-- Rollback (manual, service role): db/rollbacks/0188_mcp_grok_redirects.down.sql
-- The previous values are not restored. They were undocumented. Restoring
-- them needs a new migration with Marco's yes.

UPDATE "mcp_oauth_clients"
SET "redirect_uris" = '{}'::text[]
WHERE "client_id" = 'grok';
