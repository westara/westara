/**
 * Redirect allowlist for the pre-registered MCP clients.
 *
 * Clients are `grok`, `grok-bot`, and `cursor`. An empty list denies every
 * redirect. Local and QA can replace the list from Ops → Banks & brokers →
 * AI clients. Production refuses that write; the allowlist changes there
 * only through a migration. Service-role SQL is `replaceMcpClientRedirectUris`
 * in `mcp-oauth-store.ts`.
 *
 * Matching stays exact (OAuth 2.1). This module only decides which strings
 * an operator is allowed to store.
 */

export const MCP_OAUTH_CLIENT_IDS = ["grok", "grok-bot", "cursor"] as const;

export type McpOauthClientId = (typeof MCP_OAUTH_CLIENT_IDS)[number];

/** At most this many callbacks per client. */
export const MCP_REDIRECT_URI_LIMIT = 8;

/**
 * MCP Inspector default callbacks. The match is exact: `localhost` and
 * `127.0.0.1` are different strings, and the web app’s callback follows the
 * origin you opened (default below). CLI and TUI share the second URL.
 *
 * Register one on an existing client from Ops → Banks & brokers → AI clients
 * (one URI per line), or as service role (`neondb_owner`):
 *
 *   UPDATE mcp_oauth_clients
 *   SET redirect_uris = ARRAY['http://127.0.0.1:6274/oauth/callback']::text[]
 *   WHERE client_id = 'grok';
 *
 * A local-only test client (Ops does not edit ids other than grok, grok-bot,
 * and cursor; authorize still loads any row):
 *
 *   INSERT INTO mcp_oauth_clients
 *     (client_id, client_name, redirect_uris, display_name)
 *   VALUES (
 *     'mcp-inspector',
 *     'MCP Inspector',
 *     ARRAY['http://127.0.0.1:6274/oauth/callback']::text[],
 *     'MCP Inspector'
 *   )
 *   ON CONFLICT (client_id) DO UPDATE
 *   SET redirect_uris = EXCLUDED.redirect_uris;
 *
 * Add `'http://127.0.0.1:6276/oauth/callback'` as a second array element for
 * the CLI or TUI. Connect steps: `mcp-inspector.md` in this folder.
 */
export const MCP_INSPECTOR_WEB_REDIRECT_URI =
  "http://127.0.0.1:6274/oauth/callback";

export const MCP_INSPECTOR_CLI_REDIRECT_URI =
  "http://127.0.0.1:6276/oauth/callback";

export type McpRedirectMatch =
  | { ok: true }
  | { ok: false; error: "invalid_request"; description: string };

/**
 * Exact allowlist check (OAuth 2.1).
 *
 * An empty list denies every redirect. A mismatch denies without naming the
 * registered values or echoing the requested URI.
 */
export function matchMcpRedirectUri(
  registered: readonly string[],
  redirectUri: string,
): McpRedirectMatch {
  const requested = redirectUri.trim();
  if (!requested) {
    return {
      ok: false,
      error: "invalid_request",
      description: "redirect_uri is required.",
    };
  }
  if (registered.length === 0) {
    return {
      ok: false,
      error: "invalid_request",
      description: "This client has no registered redirect URI.",
    };
  }
  if (!registered.includes(requested)) {
    return {
      ok: false,
      error: "invalid_request",
      description: "redirect_uri does not match a registered value.",
    };
  }
  return { ok: true };
}

const MCP_REDIRECT_URI_MAX_LENGTH = 500;

const BLOCKED_SCHEMES = new Set([
  "javascript",
  "data",
  "file",
  "blob",
  "vbscript",
  "about",
]);

export function isMcpOauthClientId(value: string): value is McpOauthClientId {
  return (MCP_OAUTH_CLIENT_IDS as readonly string[]).includes(value);
}

export type McpRedirectUriResult =
  | { ok: true; uris: string[] }
  | { ok: false; error: string };

/**
 * Normalize an operator-supplied allowlist.
 *
 * An empty list is valid and means deny-all. https is allowed. http is
 * allowed only on loopback (Cursor's `http://localhost:8787/callback`, MCP
 * Inspector). A private scheme such as `cursor://` is allowed so the desktop
 * client can be registered. javascript, data, fragments, userinfo, and
 * wildcards are rejected.
 *
 * The stored string is the trimmed input, not a re-serialized URL, because
 * the OAuth check is an exact match.
 */
export function normalizeMcpRedirectUris(
  input: readonly string[],
): McpRedirectUriResult {
  if (input.length > MCP_REDIRECT_URI_LIMIT) {
    return {
      ok: false,
      error: `At most ${MCP_REDIRECT_URI_LIMIT} redirect URIs.`,
    };
  }

  const uris: string[] = [];
  for (const raw of input) {
    const value = raw.trim();
    if (!value) continue;
    if (value.length > MCP_REDIRECT_URI_MAX_LENGTH) {
      return { ok: false, error: "A redirect URI is too long." };
    }
    if (value.includes("*")) {
      return { ok: false, error: "Wildcards are not allowed." };
    }
    if (/\s/.test(value)) {
      return { ok: false, error: "A redirect URI cannot contain whitespace." };
    }

    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return { ok: false, error: "A redirect URI must be absolute." };
    }
    if (url.username || url.password) {
      return { ok: false, error: "A redirect URI cannot contain credentials." };
    }
    if (url.hash) {
      return { ok: false, error: "A redirect URI cannot contain a fragment." };
    }

    const scheme = url.protocol.replace(/:$/, "").toLowerCase();
    if (BLOCKED_SCHEMES.has(scheme)) {
      return { ok: false, error: "This redirect scheme is not allowed." };
    }
    if (scheme === "http") {
      if (!isLoopbackHost(url.hostname)) {
        return {
          ok: false,
          error: "http redirect URIs are only allowed on localhost.",
        };
      }
    } else if (scheme !== "https" && !isPrivateScheme(scheme)) {
      return { ok: false, error: "This redirect scheme is not allowed." };
    }

    if (!uris.includes(value)) uris.push(value);
  }

  return { ok: true, uris };
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/** Native-app schemes (RFC 8252), excluding the web-dangerous ones above. */
function isPrivateScheme(scheme: string): boolean {
  return /^[a-z][a-z0-9+.-]{1,31}$/.test(scheme);
}
