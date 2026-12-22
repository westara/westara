/**
 * OAuth Client ID Metadata Documents (CIMD) — pure rules.
 *
 * A CIMD client sends an https URL as its `client_id`. The authorization
 * server fetches that URL and reads the client's redirect URIs from it, so
 * ChatGPT and Claude can connect without a row in `mcp_oauth_clients`.
 * Spec: draft-ietf-oauth-client-id-metadata-document; MCP authorization
 * 2025-11-25.
 *
 * Launch allowlist (Desk 2026-12-02 D1): only the vendor hosts below. The
 * fetch therefore only reaches these hosts over https on port 443. Widening
 * the list to arbitrary hosts needs DNS pinning and a private-range check
 * in `mcp-cimd.ts` first.
 *
 * Public clients only: our token endpoint authenticates with PKCE and
 * advertises only `none`.
 */

export const MCP_CIMD_ALLOWED_HOSTS = [
  "chatgpt.com",
  "openai.com",
  "claude.ai",
  "anthropic.com",
  "cursor.com",
] as const;

/** Labels we assert ourselves. The document's `client_name` is not shown. */
const MCP_CIMD_KNOWN_LABELS: Record<string, string> = {
  "https://chatgpt.com/oauth/client.json": "ChatGPT",
  "https://claude.ai/oauth/mcp-oauth-client-metadata": "Claude",
  "https://claude.ai/oauth/claude-code-client-metadata": "Claude Code",
};

export const MCP_CIMD_CLIENT_ID_MAX_LENGTH = 2048;
export const MCP_CIMD_REDIRECT_URI_LIMIT = 8;
export const MCP_CIMD_REDIRECT_URI_MAX_LENGTH = 512;

/** True when the value looks like a URL client id (takes the CIMD path). */
export function isMcpCimdClientIdCandidate(clientId: string): boolean {
  return /^https?:\/\//i.test(clientId.trim());
}

export type McpCimdClientIdResult =
  | { ok: true; clientId: string; host: string }
  | { ok: false; reason: string };

/**
 * Validate a URL `client_id` before any fetch.
 *
 * The id is used as typed: no normalisation, because the document's own
 * `client_id` must equal it byte for byte.
 */
export function parseMcpCimdClientId(raw: string): McpCimdClientIdResult {
  const value = raw;
  if (!value || value !== value.trim()) return { ok: false, reason: "blank" };
  if (value.length > MCP_CIMD_CLIENT_ID_MAX_LENGTH) {
    return { ok: false, reason: "too_long" };
  }
  if (/[\s\\]/.test(value)) return { ok: false, reason: "bad_chars" };
  if (!value.startsWith("https://")) return { ok: false, reason: "scheme" };
  if (value.includes("#")) return { ok: false, reason: "fragment" };
  if (value.includes("?")) return { ok: false, reason: "query" };

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "parse" };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "userinfo" };
  }
  if (url.port && url.port !== "443") return { ok: false, reason: "port" };
  // The authority must be the bare host, so the string equals what we fetch.
  const authority = value.slice("https://".length).split("/")[0] ?? "";
  if (authority !== url.hostname) return { ok: false, reason: "authority" };
  const path = value.slice("https://".length + authority.length);
  if (!path || path === "/") return { ok: false, reason: "path" };
  const segments = path.split("/");
  if (
    segments.some((segment) => {
      const decoded = segment.replace(/%2e/gi, ".");
      return decoded === "." || decoded === "..";
    })
  ) {
    return { ok: false, reason: "dot_segment" };
  }
  if (url.pathname !== path) return { ok: false, reason: "path_normalised" };
  if (!(MCP_CIMD_ALLOWED_HOSTS as readonly string[]).includes(url.hostname)) {
    return { ok: false, reason: "host_not_allowed" };
  }
  return { ok: true, clientId: value, host: url.hostname };
}

export type McpCimdClient = {
  clientId: string;
  host: string;
  redirectUris: string[];
};

export type McpCimdDocumentResult =
  | { ok: true; client: McpCimdClient }
  | { ok: false; reason: string };

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function validRedirectUri(value: unknown, clientHost: string): value is string {
  if (typeof value !== "string") return false;
  if (!value || value.length > MCP_CIMD_REDIRECT_URI_MAX_LENGTH) return false;
  if (/[\s\\*]/.test(value) || value.includes("#")) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === "https:") {
    // Non-loopback callbacks must live on the client_id host.
    return url.hostname === clientHost && (!url.port || url.port === "443");
  }
  if (url.protocol === "http:") return isLoopbackHostname(url.hostname);
  return false;
}

function acceptsPublicClient(doc: Record<string, unknown>): boolean {
  const method = doc.token_endpoint_auth_method;
  if (method === undefined || method === "none") return true;
  // ChatGPT names private_key_jwt as its default but lists "none" as
  // supported; our AS advertises only "none", so that is what it uses.
  const supported = doc.token_endpoint_auth_methods_supported;
  return Array.isArray(supported) && supported.includes("none");
}

/**
 * Validate a fetched metadata document against the requested client id.
 *
 * Unknown fields are ignored. `client_name`, `logo_uri` and other URLs are
 * never fetched or rendered.
 */
export function validateMcpCimdDocument(
  clientId: string,
  host: string,
  doc: unknown,
): McpCimdDocumentResult {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { ok: false, reason: "not_object" };
  }
  const record = doc as Record<string, unknown>;
  if (record.client_id !== clientId) {
    return { ok: false, reason: "client_id_mismatch" };
  }
  if (!acceptsPublicClient(record)) {
    return { ok: false, reason: "not_public_client" };
  }
  const grantTypes = record.grant_types;
  if (
    grantTypes !== undefined &&
    !(Array.isArray(grantTypes) && grantTypes.includes("authorization_code"))
  ) {
    return { ok: false, reason: "grant_types" };
  }
  const responseTypes = record.response_types;
  if (
    responseTypes !== undefined &&
    !(Array.isArray(responseTypes) && responseTypes.includes("code"))
  ) {
    return { ok: false, reason: "response_types" };
  }
  const redirects = record.redirect_uris;
  if (
    !Array.isArray(redirects) ||
    redirects.length === 0 ||
    redirects.length > MCP_CIMD_REDIRECT_URI_LIMIT
  ) {
    return { ok: false, reason: "redirect_uris" };
  }
  if (!redirects.every((uri) => validRedirectUri(uri, host))) {
    return { ok: false, reason: "redirect_uri_invalid" };
  }
  return {
    ok: true,
    client: {
      clientId,
      host,
      redirectUris: [...new Set(redirects as string[])],
    },
  };
}

export type McpCimdRedirectMatch =
  | { ok: true }
  | { ok: false; error: "invalid_request"; description: string };

/**
 * Redirect check for a CIMD client.
 *
 * Exact string match. A loopback `http` entry (localhost, 127.0.0.1, [::1])
 * also matches the same scheme, host, path and query on any port (RFC 8252
 * §7.3; Claude Code uses an ephemeral port). A mismatch never names the
 * registered values.
 */
export function matchMcpCimdRedirectUri(
  registered: readonly string[],
  redirectUri: string,
): McpCimdRedirectMatch {
  const requested = redirectUri.trim();
  const fail = (description: string): McpCimdRedirectMatch => ({
    ok: false,
    error: "invalid_request",
    description,
  });
  if (!requested) return fail("redirect_uri is required.");
  if (registered.includes(requested)) return { ok: true };

  let req: URL;
  try {
    req = new URL(requested);
  } catch {
    return fail("redirect_uri does not match a registered value.");
  }
  if (
    req.protocol !== "http:" ||
    !isLoopbackHostname(req.hostname) ||
    req.username ||
    req.password ||
    req.hash ||
    /[\s\\]/.test(requested)
  ) {
    return fail("redirect_uri does not match a registered value.");
  }
  for (const entry of registered) {
    let reg: URL;
    try {
      reg = new URL(entry);
    } catch {
      continue;
    }
    if (reg.protocol !== "http:" || !isLoopbackHostname(reg.hostname)) continue;
    if (
      reg.hostname === req.hostname &&
      reg.pathname === req.pathname &&
      reg.search === req.search
    ) {
      return { ok: true };
    }
  }
  return fail("redirect_uri does not match a registered value.");
}

/**
 * Consent label for a URL client id: our own name for known vendor
 * documents plus the client_id host ("ChatGPT · chatgpt.com"), else the host. Never the self-asserted client_name.
 */
export function mcpCimdClientLabel(clientId: string): string | null {
  if (!isMcpCimdClientIdCandidate(clientId)) return null;
  let host: string;
  try {
    host = new URL(clientId.trim()).hostname;
  } catch {
    return null;
  }
  if (!host) return null;
  const known = MCP_CIMD_KNOWN_LABELS[clientId.trim()];
  return known ? `${known} · ${host}` : host;
}

/** Hostname of a redirect URI for the consent screen, or null. */
export function mcpRedirectHost(redirectUri: string): string | null {
  try {
    const host = new URL(redirectUri.trim()).hostname;
    return host || null;
  } catch {
    return null;
  }
}

/** Cache TTL from a Cache-Control header: max-age clamped to 5 min–1 h. */
export function mcpCimdCacheTtlMs(cacheControl: string | null): number {
  const DEFAULT = 15 * 60 * 1000;
  const MIN = 5 * 60 * 1000;
  const MAX = 60 * 60 * 1000;
  if (!cacheControl) return DEFAULT;
  if (/\bno-store\b|\bno-cache\b/i.test(cacheControl)) return MIN;
  const match = /\bmax-age\s*=\s*(\d+)/i.exec(cacheControl);
  if (!match) return DEFAULT;
  const ms = Number(match[1]) * 1000;
  return Math.min(MAX, Math.max(MIN, ms));
}
