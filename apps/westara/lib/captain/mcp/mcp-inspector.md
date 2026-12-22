# MCP Inspector check

Read-only connector. No new tools. Turn the static bearer off as soon as the smoke call returns.

Register one callback before the OAuth path. Exact match. `localhost` is not `127.0.0.1`.

| Surface               | Callback                               |
| --------------------- | -------------------------------------- |
| Inspector web         | `http://127.0.0.1:6274/oauth/callback` |
| Inspector CLI and TUI | `http://127.0.0.1:6276/oauth/callback` |

Ops → Banks & brokers → AI clients, one URI per line, on `grok`, `grok-bot`, or `cursor`. Or service role (`neondb_owner`):

```sql
UPDATE mcp_oauth_clients
SET redirect_uris = ARRAY['http://127.0.0.1:6274/oauth/callback']::text[]
WHERE client_id = 'grok';
```

A local-only test client (`mcp-inspector`) is the `INSERT` on `matchMcpRedirectUri` in `mcp-redirect-shared.ts`. Ops does not edit that id. Open the web Inspector at `http://127.0.0.1:6274` so the callback matches the row. Set Client ID to that `client_id`. This server does not do dynamic client registration. Scope for the proof call: `budget.summary.read`.

A missing or unregistered `redirect_uri` is `400` `invalid_request` with `error_description`. The body does not list registered URIs and the endpoint does not redirect.

## Static bearer

Smoke only. `MCP_CONNECTOR_ENABLED=true` and `MCP_CONNECTOR_STATIC_BEARER_ENABLED=true`, plus token, user id, and scopes. `$ORIGIN` is `MCP_CONNECTOR_URL` or `NEXTAUTH_URL`.

```bash
curl -sS -X POST "$ORIGIN/api/mcp" \
  -H "Authorization: Bearer $MCP_CONNECTOR_STATIC_BEARER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_budget_summary","arguments":{"year":2026,"month":10}}}'
```

Set `MCP_CONNECTOR_STATIC_BEARER_ENABLED=false` (or clear the token) and restart immediately after this call.

## OAuth with Inspector

Web:

1. `npx @modelcontextprotocol/inspector`
2. Open `http://127.0.0.1:6274`. Transport Streamable HTTP. URL `http://127.0.0.1:3003/api/mcp` (or `$ORIGIN/api/mcp`).
3. Client ID `grok` (or `mcp-inspector` if you inserted that row). Confirm Redirect URI is `http://127.0.0.1:6274/oauth/callback`. Scope `budget.summary.read`.
4. Connect. Sign in. On Connected apps, tick the scope and allow.
5. `tools/list` includes `get_budget_summary`. Call it with `year` `2026` and `month` `10`.

CLI (callback `http://127.0.0.1:6276/oauth/callback` must be on the same client):

```bash
npx @modelcontextprotocol/inspector --cli http://127.0.0.1:3003/api/mcp \
  --transport http \
  --client-id grok \
  --method tools/list
```

```bash
npx @modelcontextprotocol/inspector --cli http://127.0.0.1:3003/api/mcp \
  --transport http \
  --client-id grok \
  --method tools/call \
  --tool-name get_budget_summary \
  --tool-arg year=2026 \
  --tool-arg month=10
```

The CLI opens a browser for consent. A `tools/list` or `get_budget_summary` result after that consent is the proof.
