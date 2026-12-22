-- NOT A ROLLBACK.
--
-- Kill switch for the grok-bot and cursor redirect allowlists. Setting
-- redirect_uris to an empty array denies every redirect. Do not run this
-- to undo 0187. The rollback keeps the pre-0187 values (they equal 0187):
-- db/rollbacks/0187_mcp_client_redirects.down.sql
--
-- Manual, service role. Never run by the migrator. grok is left untouched.

UPDATE "mcp_oauth_clients"
SET "redirect_uris" = '{}'::text[]
WHERE "client_id" = 'grok-bot';

UPDATE "mcp_oauth_clients"
SET "redirect_uris" = '{}'::text[]
WHERE "client_id" = 'cursor';
