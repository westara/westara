/**
 * Env-gated static Bearer for MCP smoke tests.
 *
 * This is a fallback, not the primary path. OAuth consent stays the way
 * Grok Bot and Cursor connect. The static token is accepted only when
 * `MCP_CONNECTOR_STATIC_BEARER_ENABLED=true` (default off) AND the connector
 * itself is on. A half-configured env does not authenticate anyone.
 *
 * Issue (operator, not in git):
 *   openssl rand -base64 32
 *   MCP_CONNECTOR_STATIC_BEARER_ENABLED=true
 *   MCP_CONNECTOR_STATIC_BEARER_TOKEN=<that value, at least 32 characters>
 *   MCP_CONNECTOR_STATIC_BEARER_USER_ID=<existing captain uuid>
 *   MCP_CONNECTOR_STATIC_BEARER_SCOPES=budget.summary.read
 *   MCP_CONNECTOR_STATIC_BEARER_CLIENT_ID=grok-bot   # optional, default grok-bot
 * Restart or redeploy. The token is not stored in the database.
 *
 * Revoke: set `MCP_CONNECTOR_STATIC_BEARER_ENABLED=false`, or clear the
 * token, then restart or redeploy. `MCP_CONNECTOR_ENABLED=false` also stops
 * it. There is no grant row to delete. Art. 9 stays masked.
 *
 * The presented token still goes through the same scope, rate-limit, and
 * audit checks as an OAuth access token. The audience is the canonical
 * resource URI (`<origin>/api/mcp`).
 */

import { createHash, timingSafeEqual } from "node:crypto";

import {
  isMcpOauthClientId,
  type McpOauthClientId,
} from "@/lib/captain/mcp/mcp-redirect-shared";
import { type McpScope, parseMcpScopes } from "@/lib/captain/mcp/mcp-shared";

/** Stable grant id so a static call does not touch a real consent row. */
export const MCP_STATIC_BEARER_GRANT_ID =
  "00000000-0000-4000-8000-000000000001";

const TOKEN_MIN_LENGTH = 32;

const USER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type McpStaticBearerEnv = {
  MCP_CONNECTOR_STATIC_BEARER_ENABLED?: string | null;
  MCP_CONNECTOR_STATIC_BEARER_TOKEN?: string | null;
  MCP_CONNECTOR_STATIC_BEARER_USER_ID?: string | null;
  MCP_CONNECTOR_STATIC_BEARER_SCOPES?: string | null;
  MCP_CONNECTOR_STATIC_BEARER_CLIENT_ID?: string | null;
};

/**
 * `process.env` is a weak-type mismatch for {@link McpStaticBearerEnv}.
 * Callers that hold Node's env bag pick the five keys here.
 */
export function mcpStaticBearerEnvFromProcess(
  env: NodeJS.ProcessEnv,
): McpStaticBearerEnv {
  return {
    MCP_CONNECTOR_STATIC_BEARER_ENABLED:
      env.MCP_CONNECTOR_STATIC_BEARER_ENABLED,
    MCP_CONNECTOR_STATIC_BEARER_TOKEN: env.MCP_CONNECTOR_STATIC_BEARER_TOKEN,
    MCP_CONNECTOR_STATIC_BEARER_USER_ID:
      env.MCP_CONNECTOR_STATIC_BEARER_USER_ID,
    MCP_CONNECTOR_STATIC_BEARER_SCOPES: env.MCP_CONNECTOR_STATIC_BEARER_SCOPES,
    MCP_CONNECTOR_STATIC_BEARER_CLIENT_ID:
      env.MCP_CONNECTOR_STATIC_BEARER_CLIENT_ID,
  };
}

export type McpStaticBearerConfig = {
  token: string;
  userId: string;
  clientId: McpOauthClientId;
  scopes: McpScope[];
};

export type McpStaticBearerResolution = {
  config: McpStaticBearerConfig | null;
  /** The flag is on, but the token, user, or scopes cannot be used. */
  misconfigured: boolean;
};

export type McpStaticBearerStatus = {
  state: "off" | "on" | "misconfigured";
  clientId: string | null;
  scopeCount: number;
};

/** Same truthy set as the connector flag. Default off. */
function flagOn(raw: string | null | undefined): boolean {
  if (raw == null) return false;
  const value = raw.trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
}

/**
 * Read the static bearer from an env bag.
 *
 * Returns no config when the flag is off. Returns misconfigured when the
 * flag is on but the token, user id, client id, or scopes are unusable.
 */
export function resolveMcpStaticBearer(
  env: McpStaticBearerEnv,
): McpStaticBearerResolution {
  if (!flagOn(env.MCP_CONNECTOR_STATIC_BEARER_ENABLED)) {
    return { config: null, misconfigured: false };
  }

  const token = env.MCP_CONNECTOR_STATIC_BEARER_TOKEN?.trim() ?? "";
  const userId = env.MCP_CONNECTOR_STATIC_BEARER_USER_ID?.trim() ?? "";
  const clientRaw =
    env.MCP_CONNECTOR_STATIC_BEARER_CLIENT_ID?.trim() || "grok-bot";
  const scopes = parseMcpScopes(env.MCP_CONNECTOR_STATIC_BEARER_SCOPES);

  const tokenOk = token.length >= TOKEN_MIN_LENGTH && !/\s/.test(token);
  const userOk = USER_ID_PATTERN.test(userId);
  const clientOk = isMcpOauthClientId(clientRaw);
  if (!tokenOk || !userOk || !clientOk || scopes.length === 0) {
    return { config: null, misconfigured: true };
  }

  return {
    config: {
      token,
      userId,
      clientId: clientRaw,
      scopes,
    },
    misconfigured: false,
  };
}

/** Operator-facing status. Never includes the token or the user id. */
export function describeMcpStaticBearer(
  env: McpStaticBearerEnv,
): McpStaticBearerStatus {
  const resolved = resolveMcpStaticBearer(env);
  if (resolved.misconfigured) {
    return { state: "misconfigured", clientId: null, scopeCount: 0 };
  }
  if (!resolved.config) {
    return { state: "off", clientId: null, scopeCount: 0 };
  }
  return {
    state: "on",
    clientId: resolved.config.clientId,
    scopeCount: resolved.config.scopes.length,
  };
}

/**
 * Compare a presented bearer with the configured token.
 *
 * Both sides are hashed first so the compare does not leak the secret's
 * length and the raw token is not the thing held in the equal buffers.
 */
export function mcpStaticBearerMatches(
  presented: string,
  expected: string,
): boolean {
  const left = createHash("sha256").update(presented, "utf8").digest();
  const right = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(left, right);
}

/** Rate-limit key. A hash prefix, never the raw token. */
export function mcpStaticBearerTokenId(token: string): string {
  const digest = createHash("sha256")
    .update(token, "utf8")
    .digest("hex")
    .slice(0, 16);
  return `static:${digest}`;
}

/**
 * The principal a matching static bearer acts as.
 *
 * `includeArt9` is always false. Scopes are exactly the configured list.
 * `audience` must be the canonical resource URI.
 */
export function buildMcpStaticBearerPrincipal(
  config: McpStaticBearerConfig,
  resource: string,
): {
  id: string;
  grantId: string;
  kind: "access";
  scopes: McpScope[];
  audience: string;
  includeArt9: false;
  userId: string;
  clientId: McpOauthClientId;
} {
  return {
    id: mcpStaticBearerTokenId(config.token),
    grantId: MCP_STATIC_BEARER_GRANT_ID,
    kind: "access",
    scopes: config.scopes,
    audience: resource,
    includeArt9: false,
    userId: config.userId,
    clientId: config.clientId,
  };
}
