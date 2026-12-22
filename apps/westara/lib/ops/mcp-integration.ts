import "server-only";

import { and, asc, count, desc, eq, gte, sql } from "drizzle-orm";
import { mcpArt9ConsentActive } from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  MCP_RATE_LIMITS,
  MCP_SCOPES,
  mcpPublicOrigin,
  mcpResourceUri,
  parseMcpScopes,
} from "@/lib/captain/mcp/mcp-shared";
import {
  describeMcpStaticBearer,
  mcpStaticBearerEnvFromProcess,
} from "@/lib/captain/mcp/mcp-static-bearer-shared";
import { withOwnerDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  mcpAuditLog,
  mcpOauthClients,
  mcpOauthGrants,
  mcpOauthTokens,
} from "@/lib/db/mcp-schema";
import { policyMcpConnectorEnabled } from "@/lib/ops/platform-policy";
import { peekPlatformRuntimeSettings } from "@/lib/ops/platform-runtime-settings";

/**
 * Ops report for the MCP connector.
 *
 * Counts and states only. No budget data, no payees, no amounts, no
 * captain names — the connector hands budget data to a third-party AI
 * client, so the operator view stays metadata only.
 */

export type OpsMcpConnection = {
  clientId: string;
  scopes: string[];
  includeArt9: boolean;
  grantedAt: string;
  lastUsedAt: string | null;
  /** Captain email. Ops support needs to answer "who connected what". */
  email: string;
};

export type OpsMcpToolUsage = {
  tool: string;
  calls: number;
  errors: number;
};

export type OpsMcpReport = {
  generatedAt: string;
  deploymentMode: string;
  /** Effective state — env hard-off and Ops soft pause combined. */
  connectorEnabled: boolean;
  /** The env hard-off on its own. */
  envEnabled: boolean;
  /** The Ops soft pause on its own. */
  platformFlag: boolean | null;
  /** Canonical MCP endpoint. */
  resourceUri: string;
  /** Where the connector is served from. */
  publicOrigin: string;
  /** BANKSapi rows are blocked (`MCP_BLOCK_BANKSAPI`). */
  banksapiBlocked: boolean;
  scopes: readonly string[];
  rateLimits: {
    perTokenMax: number;
    perUserMax: number;
    globalMax: number;
    windowMs: number;
  };
  totals: {
    grants: number;
    activeGrants: number;
    liveTokens: number;
    callsLast30Days: number;
    callsLast24Hours: number;
  };
  connections: OpsMcpConnection[];
  toolUsage: OpsMcpToolUsage[];
  /** Distinct captains that connected an AI client. */
  connectedCaptains: number;
  /** Pre-registered clients and the exact redirect allowlist. */
  clients: Array<{
    clientId: string;
    displayName: string;
    redirectUris: string[];
  }>;
  /**
   * Static bearer status. Never the token and never the user id.
   * `misconfigured` means the flag is on but the token, user, or scopes
   * cannot be used, so the bearer is ignored.
   */
  staticBearer: {
    state: "off" | "on" | "misconfigured";
    clientId: string | null;
    scopeCount: number;
  };
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Build the MCP connector report. Counts and states only. */
export async function buildOpsMcpReport(): Promise<OpsMcpReport> {
  const now = Date.now();
  const since30d = new Date(now - 30 * DAY_MS);
  const since24h = new Date(now - DAY_MS);

  return withOwnerDb(async (db) => {
    // The reads are independent.
    const [
      grantResult,
      tokenResult,
      callResult,
      connectionRows,
      usageRows,
      clientRows,
    ] = await Promise.all([
      db
        .select({
          total: count(),
          active: sql<number>`count(*) FILTER (WHERE ${mcpOauthGrants.revokedAt} IS NULL)::int`,
        })
        .from(mcpOauthGrants),
      db
        .select({ live: count() })
        .from(mcpOauthTokens)
        .where(
          and(
            sql`${mcpOauthTokens.revokedAt} IS NULL`,
            sql`${mcpOauthTokens.expiresAt} > now()`,
          ),
        ),
      db
        .select({
          total30d: sql<number>`count(*) FILTER (WHERE ${mcpAuditLog.createdAt} >= ${since30d})::int`,
          total24h: sql<number>`count(*) FILTER (WHERE ${mcpAuditLog.createdAt} >= ${since24h})::int`,
        })
        .from(mcpAuditLog)
        .where(sql`${mcpAuditLog.tool} <> 'rate'`),
      // Per-captain connections. Email only — no budget data.
      db
        .select({
          clientId: mcpOauthGrants.clientId,
          scopes: mcpOauthGrants.scopes,
          includeArt9: mcpOauthGrants.includeArt9,
          art9ConsentedAt: mcpOauthGrants.art9ConsentedAt,
          art9WithdrawnAt: mcpOauthGrants.art9WithdrawnAt,
          grantedAt: mcpOauthGrants.grantedAt,
          lastUsedAt: mcpOauthGrants.lastUsedAt,
          revokedAt: mcpOauthGrants.revokedAt,
          email: users.email,
        })
        .from(mcpOauthGrants)
        .innerJoin(users, eq(users.id, mcpOauthGrants.userId))
        .where(sql`${mcpOauthGrants.revokedAt} IS NULL`)
        .orderBy(desc(mcpOauthGrants.lastUsedAt))
        .limit(100),
      // Tool usage over 30 days.
      db
        .select({
          tool: mcpAuditLog.tool,
          calls: count(),
          errors: sql<number>`count(*) FILTER (WHERE ${mcpAuditLog.result} = 'error')::int`,
        })
        .from(mcpAuditLog)
        .where(
          and(
            gte(mcpAuditLog.createdAt, since30d),
            sql`${mcpAuditLog.tool} <> 'rate'`,
          ),
        )
        .groupBy(mcpAuditLog.tool)
        .orderBy(desc(count())),
      db
        .select({
          clientId: mcpOauthClients.clientId,
          displayName: mcpOauthClients.displayName,
          redirectUris: mcpOauthClients.redirectUris,
        })
        .from(mcpOauthClients)
        .orderBy(asc(mcpOauthClients.clientId)),
    ]);

    const platformFlag =
      peekPlatformRuntimeSettings()?.flags.mcpConnectorEnabled ?? null;
    const envEnabled = (() => {
      const raw = process.env.MCP_CONNECTOR_ENABLED?.trim().toLowerCase();
      return raw === "true" || raw === "1" || raw === "yes";
    })();

    return {
      generatedAt: new Date(now).toISOString(),
      deploymentMode: process.env.DEPLOYMENT_MODE ?? "saas",
      connectorEnabled: policyMcpConnectorEnabled(),
      envEnabled,
      platformFlag,
      resourceUri: mcpResourceUri(),
      publicOrigin: mcpPublicOrigin(),
      banksapiBlocked: !(
        process.env.MCP_BLOCK_BANKSAPI?.trim().toLowerCase() === "false"
      ),
      scopes: MCP_SCOPES,
      rateLimits: {
        perTokenMax: MCP_RATE_LIMITS.perToken.max,
        perUserMax: MCP_RATE_LIMITS.perUser.max,
        globalMax: MCP_RATE_LIMITS.global.max,
        windowMs: MCP_RATE_LIMITS.perToken.windowMs,
      },
      totals: {
        grants: grantResult[0]?.total ?? 0,
        activeGrants: grantResult[0]?.active ?? 0,
        liveTokens: tokenResult[0]?.live ?? 0,
        callsLast30Days: callResult[0]?.total30d ?? 0,
        callsLast24Hours: callResult[0]?.total24h ?? 0,
      },
      connections: connectionRows.map((row) => ({
        clientId: row.clientId,
        scopes: parseMcpScopes(row.scopes),
        includeArt9: mcpArt9ConsentActive({
          includeArt9: row.includeArt9,
          consentedAt: row.art9ConsentedAt,
          withdrawnAt: row.art9WithdrawnAt,
          revokedAt: row.revokedAt,
        }),
        grantedAt: row.grantedAt.toISOString(),
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
        email: row.email,
      })),
      toolUsage: usageRows.map((row) => ({
        tool: row.tool,
        calls: row.calls,
        errors: row.errors,
      })),
      connectedCaptains: new Set(connectionRows.map((row) => row.email)).size,
      clients: clientRows.map((row) => ({
        clientId: row.clientId,
        displayName: row.displayName,
        redirectUris: row.redirectUris ?? [],
      })),
      staticBearer: describeMcpStaticBearer(
        mcpStaticBearerEnvFromProcess(process.env),
      ),
    };
  });
}

/** Revoke every grant for one client. Used by the Ops kill switch. */
export async function revokeAllMcpGrantsForClient(
  clientId: string,
): Promise<number> {
  return withOwnerDb(async (db) => {
    const deleted = await db
      .delete(mcpOauthGrants)
      .where(eq(mcpOauthGrants.clientId, clientId))
      .returning({ id: mcpOauthGrants.id });
    return deleted.length;
  });
}

/** Revoke every MCP grant, whatever the client. */
export async function revokeAllMcpGrants(): Promise<number> {
  return withOwnerDb(async (db) => {
    const deleted = await db
      .delete(mcpOauthGrants)
      .returning({ id: mcpOauthGrants.id });
    return deleted.length;
  });
}

/** Revoke the grants of one captain. */
export async function revokeMcpGrantsForUser(userId: string): Promise<number> {
  return withOwnerDb(async (db) => {
    const deleted = await db
      .delete(mcpOauthGrants)
      .where(eq(mcpOauthGrants.userId, userId))
      .returning({ id: mcpOauthGrants.id });
    return deleted.length;
  });
}

/** Distinct clients that have at least one live grant. */
export async function listActiveMcpClients(): Promise<string[]> {
  return withOwnerDb(async (db) => {
    const rows = await db
      .selectDistinct({ clientId: mcpOauthGrants.clientId })
      .from(mcpOauthGrants)
      .where(sql`${mcpOauthGrants.revokedAt} IS NULL`);
    return rows.map((row) => row.clientId);
  });
}
