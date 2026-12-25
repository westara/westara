/**
 * MCP connector — protocol and scope constants.
 *
 * Client-safe: no DB, no secrets. The canonical resource URI is the app
 * origin plus `/mcp`; every token is audience-bound to it (RFC 8707).
 */

import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { mcpCimdClientLabel } from "@/lib/captain/mcp/mcp-cimd-shared";

/** PKCE methods this authorization server accepts. OAuth 2.1: S256 only. */
export const MCP_CODE_CHALLENGE_METHODS = ["S256"] as const;

/** Scope names. Kept short and stable — they appear in the consent screen. */
export const MCP_SCOPES = [
  "budget.summary.read",
  "budget.transactions.read",
  "budget.rules.read",
  "budget.contracts.read",
  "cash.wallets.read",
  "wealth.holdings.read",
  "wealth.illiquid.read",
  "budget.savings_goals.read",
  "wealth.net_worth.read",
  "wealth.accounts.read",
  "household.members.read",
  "budget.forecast.read",
] as const;

export type McpScope = (typeof MCP_SCOPES)[number];

export function isMcpScope(value: string): value is McpScope {
  return (MCP_SCOPES as readonly string[]).includes(value);
}

const MCP_CLIENT_LABELS: Record<string, string> = {
  "grok-bot": "Grok Bot",
  grok: "Grok",
  cursor: "Cursor",
};

/**
 * Readable name for the consent subtitle. A CIMD URL id shows our own name
 * for a known vendor document, else its host. Unknown ids become title case.
 */
export function mcpClientLabel(clientId: string): string {
  const cimd = mcpCimdClientLabel(clientId);
  if (cimd) return cimd;
  const id = clientId.trim().toLowerCase();
  if (!id) return "";
  const known = MCP_CLIENT_LABELS[id];
  if (known) return known;
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Parse a space-separated OAuth scope string into known scopes. */
export function parseMcpScopes(value: string | null | undefined): McpScope[] {
  if (!value) return [];
  const out: McpScope[] = [];
  for (const part of value.split(/[\s+]+/)) {
    const trimmed = part.trim();
    if (trimmed && isMcpScope(trimmed)) out.push(trimmed);
  }
  return [...new Set(out)];
}

/**
 * Scopes that were both requested by the client and ticked by the captain.
 *
 * Unknown names are dropped. Nothing is added. An unticked scope is not
 * granted, even when the client asked for it.
 */
export function intersectGrantedMcpScopes(
  requested: string | null | undefined,
  selected: string | null | undefined,
): McpScope[] {
  const allowed = new Set(parseMcpScopes(requested));
  return parseMcpScopes(selected).filter((scope) => allowed.has(scope));
}

export function serializeMcpScopes(scopes: readonly McpScope[]): string {
  return scopes.join(" ");
}

/** Every scope the connector can grant. */
export const MCP_ALL_SCOPES: readonly McpScope[] = MCP_SCOPES;

/**
 * Tool → required scope. A tool is only listed and only callable when the
 * token carries the scope.
 */
export const MCP_TOOL_SCOPE: Record<string, McpScope> = {
  get_budget_summary: "budget.summary.read",
  list_transactions: "budget.transactions.read",
  list_budget_rules: "budget.rules.read",
  list_contracts: "budget.contracts.read",
  get_cash_wallets: "cash.wallets.read",
  list_holdings: "wealth.holdings.read",
  list_holding_lots: "wealth.holdings.read",
  list_illiquid_assets: "wealth.illiquid.read",
  list_savings_goals: "budget.savings_goals.read",
  simulate_savings_goal: "budget.savings_goals.read",
  search_transactions: "budget.transactions.read",
  spending_by_category: "budget.transactions.read",
  list_upcoming_debits: "budget.contracts.read",
  get_net_worth: "wealth.net_worth.read",
  list_accounts: "wealth.accounts.read",
  list_household_members: "household.members.read",
  forecast_cashflow: "budget.forecast.read",
};

/** Scope required per tool, for the 403 challenge. */
export function mcpScopeForTool(tool: string): McpScope | null {
  return MCP_TOOL_SCOPE[tool] ?? null;
}

/** Access token lifetime. Short: the refresh token carries the session. */
export const MCP_ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000;

/** Refresh token lifetime. Capped by the legal 90-day grant limit. */
export const MCP_REFRESH_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

/** How long an issued refresh token may live beyond the grant start. */
export const MCP_MAX_GRANT_AGE_MS = 90 * 24 * 60 * 60 * 1000;

/** Authorization code lifetime. */
export const MCP_AUTH_CODE_TTL_MS = 5 * 60 * 1000;

/** MCP protocol revision this server implements. */
export const MCP_PROTOCOL_VERSION = "2025-06-18";

/** Server identity sent in `initialize`. */
export const MCP_SERVER_NAME = "westara";

/** Registry card title. Kept next to the protocol `serverInfo` title. */
export const MCP_SERVER_TITLE = "Westara Software";

/** Registry card version. This is the server version, not the protocol date. */
export const MCP_SERVER_VERSION = WESTARA_PRODUCT_VERSION;

/**
 * Anonymous discovery body cap, in bytes. Checked before `JSON.parse`.
 * Authenticated requests are not capped here.
 */
export const MCP_ANONYMOUS_MAX_BODY_BYTES = 64 * 1024;

/** Anonymous JSON-RPC batch cap. A longer batch is rejected before dispatch. */
export const MCP_ANONYMOUS_MAX_BATCH = 4;

/** Path of the Streamable HTTP endpoint. */
export const MCP_ENDPOINT_PATH = "/api/mcp";

/** Path of the OAuth 2.0 authorization server metadata (RFC 8414). */
export const MCP_OAUTH_METADATA_PATH =
  "/.well-known/oauth-authorization-server";

/** Path of the protected resource metadata (RFC 9728). */
export const MCP_PROTECTED_RESOURCE_METADATA_PATH =
  "/.well-known/oauth-protected-resource";

/**
 * Server card for clients that look up `/.well-known/mcp-server` before
 * they speak MCP. Parqet publishes the same path. The `resource` field is
 * always {@link mcpResourceUri} — the audience every token is bound to.
 */
export const MCP_SERVER_DISCOVERY_PATH = "/.well-known/mcp-server";

/**
 * OpenAI plugin portal domain verification. The route returns the exact
 * token from `OPENAI_APPS_CHALLENGE_TOKEN` as plain text, or 404 when unset.
 */
export const OPENAI_APPS_CHALLENGE_PATH = "/.well-known/openai-apps-challenge";

/** The challenge token if it is a plausible single token, else null. */
export function openAiAppsChallengeToken(
  raw: string | undefined,
): string | null {
  const value = raw?.trim() ?? "";
  if (!value || value.length > 512) return null;
  if (!/^[\x21-\x7e]+$/.test(value)) return null;
  return value;
}

/** Liveness probe advertised by the server card. Not the deep `/api/health`. */
export const MCP_HEALTH_PATH = "/health";

/** Card revision. This is the discovery document, not the app version. */
export const MCP_DISCOVERY_VERSION = "1";

/**
 * Path-specific protected resource metadata (RFC 9728 §3.1).
 *
 * Derived from the endpoint path so the two can never drift: the metadata
 * for a resource at `/api/mcp` lives at
 * `/.well-known/oauth-protected-resource/api/mcp`.
 */
export function mcpResourceMetadataPath(endpointPath: string): string {
  return `${MCP_PROTECTED_RESOURCE_METADATA_PATH}${endpointPath}`;
}

/**
 * Public origin of this deployment.
 *
 * `MCP_CONNECTOR_URL` overrides it when the connector is served from a
 * dedicated host (for example `https://mcp.westara.io`). The value must be
 * an origin — no path, no trailing slash.
 */
export function mcpPublicOrigin(): string {
  const configured =
    process.env.MCP_CONNECTOR_URL ??
    process.env.NEXTAUTH_URL ??
    process.env.AUTH_URL ??
    "http://localhost:3003";
  return configured.replace(/\/+$/, "");
}

/**
 * RFC 9728 `WWW-Authenticate` challenge.
 *
 * The HTTP 401 header and a tool-level `_meta["mcp/www_authenticate"]`
 * entry both use this string. Pass `scope` when the token is missing that
 * scope so the challenge carries `scope=<required scope>`.
 */
export function buildWwwAuthenticate(scope?: string): string {
  const resourceMetadata = `${mcpPublicOrigin()}${mcpResourceMetadataPath(MCP_ENDPOINT_PATH)}`;
  // RFC 6750 §3 / RFC 9728 §5.1: quoted auth-params, comma-separated.
  // Scope names and our origin never contain quotes or backslashes.
  const params = [`resource_metadata="${resourceMetadata}"`];
  if (scope) params.push(`scope="${scope}"`);
  return `Bearer ${params.join(", ")}`;
}

/**
 * Canonical MCP resource URI (RFC 8707).
 *
 * Every access token is audience-bound to this value.
 */
export function mcpResourceUri(): string {
  return `${mcpPublicOrigin()}${MCP_ENDPOINT_PATH}`;
}

/**
 * First absolute http(s) issuer in the list.
 *
 * A missing value must not become the query string "undefined". Inspector
 * compares this with the metadata issuer and rejects anything else.
 */
export function mcpAuthorizationIssuer(
  candidates: readonly (string | null | undefined)[],
  fallbackOrigin: string,
): string {
  for (const candidate of candidates) {
    const value = candidate?.trim() ?? "";
    if (value.startsWith("http://") || value.startsWith("https://")) {
      return value;
    }
  }
  return fallbackOrigin;
}

/**
 * Authorization response for the client callback (RFC 9207).
 *
 * `iss` is the authorization-server issuer, the same origin advertised in
 * the metadata document. The client rejects the callback when it is missing.
 */
export function mcpAuthorizationRedirect(input: {
  redirectUri: string;
  code: string;
  state: string | null;
  issuer: string;
}): string {
  const redirect = new URL(input.redirectUri);
  redirect.searchParams.set("code", input.code);
  if (input.state) redirect.searchParams.set("state", input.state);
  redirect.searchParams.set("iss", input.issuer);
  return redirect.toString();
}

/**
 * True when a presented RFC 8707 resource is this server.
 *
 * An omitted resource means the canonical URI. A different path or origin
 * is not accepted — tokens stay audience-bound to `/api/mcp`.
 */
export function mcpAudienceMatches(
  resource: string | null | undefined,
): boolean {
  const value = resource?.trim() ?? "";
  if (!value) return true;
  return value === mcpResourceUri();
}

/** JSON body of `GET /.well-known/mcp-server`. */
export function buildMcpServerDiscovery(): {
  name: string;
  version: string;
  description: string;
  vendor: string;
  capabilities: { tools: true; resources: false; prompts: false };
  endpoints: {
    health: string;
    mcp: string;
    oauth_protected_resource: string;
    oauth_authorization_server: string;
  };
  resource: string;
} {
  return {
    name: MCP_SERVER_NAME,
    version: MCP_DISCOVERY_VERSION,
    description: "Westara read-only budget connector for connected AI clients.",
    vendor: "Westara",
    capabilities: { tools: true, resources: false, prompts: false },
    endpoints: {
      health: MCP_HEALTH_PATH,
      mcp: MCP_ENDPOINT_PATH,
      oauth_protected_resource: mcpResourceMetadataPath(MCP_ENDPOINT_PATH),
      oauth_authorization_server: MCP_OAUTH_METADATA_PATH,
    },
    resource: mcpResourceUri(),
  };
}

/** JSON body of `GET /health` while the connector is on. */
export function buildMcpHealthBody(now: Date = new Date()): {
  status: "ok";
  timestamp: string;
  resource: string;
} {
  return {
    status: "ok",
    timestamp: now.toISOString(),
    resource: mcpResourceUri(),
  };
}

/**
 * Per-token, per-user and global rate limits. Counts are requests per
 * window. The global cap protects the app instance, not the captain.
 */
export const MCP_RATE_LIMITS = {
  /** Per access token. */
  perToken: { max: 60, windowMs: 60_000 },
  /** Per captain across every token they hold. */
  perUser: { max: 300, windowMs: 60_000 },
  /** Global cap for the connector. */
  global: { max: 5000, windowMs: 60_000 },
} as const;

/** Rows a single tool call may return before it is capped. */
export const MCP_TOOL_ROW_CAP = 200;

/** Tool names, for validation and the audit log. */
export const MCP_TOOL_NAMES = Object.keys(MCP_TOOL_SCOPE);

/**
 * Audit `tool` value used by the rate-limit counters. Counter rows are
 * bookkeeping, not captain-visible tool calls.
 */
export const MCP_RATE_COUNTER_TOOL = "rate";

/**
 * Stable order of the scopes.
 *
 * next-intl reads "." as a path separator, so a scope name cannot be a
 * message key. The consent screen keys its localized scope hint by the
 * scope's index in this list. Append a new scope. Inserting one moves
 * every later hint.
 */
export const MCP_SCOPE_ORDER: readonly McpScope[] = [
  "budget.summary.read",
  "budget.transactions.read",
  "budget.rules.read",
  "budget.contracts.read",
  "cash.wallets.read",
  "wealth.holdings.read",
  "wealth.illiquid.read",
  "budget.savings_goals.read",
  "wealth.net_worth.read",
  "wealth.accounts.read",
  "household.members.read",
  "budget.forecast.read",
];

/** Index of a scope in {@link MCP_SCOPE_ORDER}, or -1 when unknown. */
export function mcpScopeIndex(scope: string): number {
  return MCP_SCOPE_ORDER.indexOf(scope as McpScope);
}

/**
 * Period bounds for a budget summary.
 *
 * `from` is inclusive, `to` is exclusive — it is the first day of the next
 * period. December rolls into January of the next year.
 */
export function mcpSummaryPeriod(
  year: number,
  month: number | null,
): { from: string; to: string } {
  const monthStart = (y: number, m: number) =>
    `${y}-${String(m).padStart(2, "0")}-01`;
  if (month == null) {
    return { from: `${year}-01-01`, to: `${year + 1}-01-01` };
  }
  return {
    from: monthStart(year, month),
    to: monthStart(
      month === 12 ? year + 1 : year,
      month === 12 ? 1 : month + 1,
    ),
  };
}
