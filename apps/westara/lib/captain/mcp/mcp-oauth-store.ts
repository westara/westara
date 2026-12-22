import "server-only";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import {
  MCP_ART9_CONSENT_VERSION,
  mcpArt9ConsentActive,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import { recordMcpAudit } from "@/lib/captain/mcp/mcp-audit";
import {
  isMcpOauthClientReadRetryable,
  mcpOauthSqlState,
} from "@/lib/captain/mcp/mcp-oauth-http-shared";
import {
  isMcpOauthClientId,
  normalizeMcpRedirectUris,
} from "@/lib/captain/mcp/mcp-redirect-shared";
import {
  intersectGrantedMcpScopes,
  MCP_MAX_GRANT_AGE_MS,
  type McpScope,
  parseMcpScopes,
  serializeMcpScopes,
} from "@/lib/captain/mcp/mcp-shared";
import {
  hashMcpToken,
  verifyMcpPkceChallenge,
} from "@/lib/captain/mcp/mcp-token-crypto";
import {
  type CaptainDb,
  withServiceDb,
  withServiceDbTransaction,
} from "@/lib/db";
import {
  mcpOauthClients,
  mcpOauthGrants,
  mcpOauthTokens,
} from "@/lib/db/mcp-schema";
import { logger } from "@/lib/logger";

export type McpOauthClient = {
  clientId: string;
  clientName: string;
  displayName: string;
  redirectUris: string[];
};

export type McpGrant = {
  id: string;
  userId: string;
  clientId: string;
  scopes: McpScope[];
  includeArt9: boolean;
  grantedAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

export type McpIssuedToken = {
  id: string;
  grantId: string;
  kind: "access" | "refresh";
  scopes: McpScope[];
  audience: string;
  codeChallenge: string | null;
  codeChallengeMethod: string | null;
  familyId: string | null;
  expiresAt: Date;
  userId: string;
  clientId: string;
  includeArt9: boolean;
};

function toMcpGrant(row: typeof mcpOauthGrants.$inferSelect): McpGrant {
  return {
    id: row.id,
    userId: row.userId,
    clientId: row.clientId,
    scopes: parseMcpScopes(row.scopes),
    includeArt9: mcpArt9ConsentActive({
      includeArt9: row.includeArt9,
      consentedAt: row.art9ConsentedAt,
      withdrawnAt: row.art9WithdrawnAt,
      revokedAt: row.revokedAt,
    }),
    grantedAt: row.grantedAt,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
  };
}

async function auditArt9Consent(input: {
  userId: string;
  clientId: string;
  on: boolean;
}): Promise<void> {
  await recordMcpAudit({
    userId: input.userId,
    clientId: input.clientId,
    tool: "mcp.meta",
    scopes: input.on ? "art9.grant" : "art9.withdraw",
    result: "ok",
    rowCount: 0,
  });
}

function toMcpOauthClient(
  row: typeof mcpOauthClients.$inferSelect,
): McpOauthClient {
  return {
    clientId: row.clientId,
    clientName: row.clientName,
    displayName: row.displayName,
    redirectUris: row.redirectUris ?? [],
  };
}

async function selectMcpOauthClients(db: CaptainDb): Promise<McpOauthClient[]> {
  const rows = await db.select().from(mcpOauthClients);
  return rows.map(toMcpOauthClient);
}

/**
 * All pre-registered clients.
 *
 * A lock abort or a statement timeout is retried once. Connection loss is
 * left to `withServiceDb`, which already retries that once. Schema errors
 * are not retried.
 */
export async function listMcpOauthClients(): Promise<McpOauthClient[]> {
  return withServiceDb(async (db) => {
    try {
      return await selectMcpOauthClients(db);
    } catch (err) {
      if (!isMcpOauthClientReadRetryable(err)) throw err;
      logger.warn("mcp.oauth.client_read_retry", {
        code: mcpOauthSqlState(err),
      });
      return selectMcpOauthClients(db);
    }
  });
}

/** One pre-registered client, or null. */
export async function getMcpOauthClient(
  clientId: string,
): Promise<McpOauthClient | null> {
  const clients = await listMcpOauthClients();
  return clients.find((client) => client.clientId === clientId) ?? null;
}

/**
 * Replace the redirect allowlist for one pre-registered client.
 *
 * Only `grok`, `grok-bot`, and `cursor` can be updated. This does not create
 * a client. An empty list denies every redirect (the safe default).
 *
 * Ops → Banks & brokers → AI clients writes the same column outside
 * production. Production Ops POST is refused; ship an allowlist migration.
 * Service-role SQL, when the panel is not reachable:
 *
 *   UPDATE mcp_oauth_clients
 *   SET redirect_uris = ARRAY[
 *     'https://grok.com/connectors-oauth-exchange-code/',
 *     'http://localhost:8787/callback'
 *   ]::text[]
 *   WHERE client_id = 'grok-bot';
 *
 *   -- deny every redirect again
 *   UPDATE mcp_oauth_clients
 *   SET redirect_uris = '{}'::text[]
 *   WHERE client_id = 'grok-bot';
 *
 * Paste the exact callback the client sends. The match is exact.
 */
export async function replaceMcpClientRedirectUris(
  clientId: string,
  redirectUris: readonly string[],
): Promise<McpOauthClient | null> {
  if (!isMcpOauthClientId(clientId)) return null;
  const normalized = normalizeMcpRedirectUris(redirectUris);
  if (!normalized.ok) return null;

  return withServiceDb(async (db) => {
    const [row] = await db
      .update(mcpOauthClients)
      .set({ redirectUris: [...normalized.uris] })
      .where(eq(mcpOauthClients.clientId, clientId))
      .returning();
    if (!row) return null;
    return {
      clientId: row.clientId,
      clientName: row.clientName,
      displayName: row.displayName,
      redirectUris: row.redirectUris ?? [],
    };
  });
}

/**
 * The live grant for a (user, client) pair, or null when the captain never
 * consented or revoked. A revoked grant is treated as absent.
 */
export async function getMcpGrant(
  userId: string,
  clientId: string,
): Promise<McpGrant | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select()
      .from(mcpOauthGrants)
      .where(
        and(
          eq(mcpOauthGrants.userId, userId),
          eq(mcpOauthGrants.clientId, clientId),
        ),
      )
      .limit(1);
    if (!row) return null;
    return toMcpGrant(row);
  });
}

/** Every live grant of a captain. Used by the "Connected apps" settings page. */
export async function listMcpGrantsForUser(
  userId: string,
): Promise<McpGrant[]> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select()
      .from(mcpOauthGrants)
      .where(eq(mcpOauthGrants.userId, userId));
    return rows.map((row) => toMcpGrant(row));
  });
}

/**
 * Create or replace the grant for a (user, client). A fresh consent screen
 * replaces the previous scopes.
 *
 * `includeArt9: true` records Art. 9 consent. `false` does not withdraw an
 * existing consent: the OAuth screen does not show that checkbox. Withdraw
 * with {@link setMcpGrantArt9}.
 */
export async function upsertMcpGrant(input: {
  userId: string;
  clientId: string;
  scopes: readonly McpScope[];
  includeArt9: boolean;
}): Promise<McpGrant> {
  const now = new Date();
  const grant = await withServiceDb(async (db) => {
    const art9On = input.includeArt9
      ? {
          includeArt9: true,
          art9ConsentedAt: now,
          art9ConsentVersion: MCP_ART9_CONSENT_VERSION,
          art9WithdrawnAt: null,
        }
      : {
          includeArt9: false,
        };
    const [row] = await db
      .insert(mcpOauthGrants)
      .values({
        userId: input.userId,
        clientId: input.clientId,
        scopes: serializeMcpScopes(input.scopes),
        includeArt9: input.includeArt9,
        art9ConsentedAt: input.includeArt9 ? now : null,
        art9ConsentVersion: input.includeArt9 ? MCP_ART9_CONSENT_VERSION : null,
        art9WithdrawnAt: null,
      })
      .onConflictDoUpdate({
        target: [mcpOauthGrants.userId, mcpOauthGrants.clientId],
        set: {
          scopes: serializeMcpScopes(input.scopes),
          grantedAt: now,
          revokedAt: null,
          // A scope re-save without the Art. 9 checkbox must not withdraw.
          ...(input.includeArt9 ? art9On : {}),
        },
      })
      .returning();
    return toMcpGrant(row);
  });
  if (input.includeArt9) {
    await auditArt9Consent({
      userId: input.userId,
      clientId: input.clientId,
      on: true,
    });
  }
  return grant;
}

/**
 * Turn Art. 9 consent on or off for one live grant. The OAuth grant stays.
 * Off sets `art9_withdrawn_at` immediately so the next read is masked.
 */
export async function setMcpGrantArt9(input: {
  userId: string;
  clientId: string;
  on: boolean;
}): Promise<McpGrant | null> {
  const now = new Date();
  const grant = await withServiceDb(async (db) => {
    const [row] = await db
      .update(mcpOauthGrants)
      .set(
        input.on
          ? {
              includeArt9: true,
              art9ConsentedAt: now,
              art9ConsentVersion: MCP_ART9_CONSENT_VERSION,
              art9WithdrawnAt: null,
            }
          : {
              includeArt9: false,
              art9WithdrawnAt: now,
            },
      )
      .where(
        and(
          eq(mcpOauthGrants.userId, input.userId),
          eq(mcpOauthGrants.clientId, input.clientId),
          isNull(mcpOauthGrants.revokedAt),
        ),
      )
      .returning();
    return row ? toMcpGrant(row) : null;
  });
  if (!grant) return null;
  await auditArt9Consent({
    userId: input.userId,
    clientId: input.clientId,
    on: input.on,
  });
  return grant;
}

/**
 * Revoke a grant and every token under it. Deleting the grant cascades to
 * the tokens, so access tokens stop working immediately.
 */
export async function revokeMcpGrant(
  userId: string,
  clientId: string,
): Promise<boolean> {
  return withServiceDb(async (db) => {
    const deleted = await db
      .delete(mcpOauthGrants)
      .where(
        and(
          eq(mcpOauthGrants.userId, userId),
          eq(mcpOauthGrants.clientId, clientId),
        ),
      )
      .returning({ id: mcpOauthGrants.id });
    return deleted.length > 0;
  });
}

/** Mark the grant as used. Cheap: one row update per successful tool call. */
export async function touchMcpGrant(grantId: string): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .update(mcpOauthGrants)
      .set({ lastUsedAt: new Date() })
      .where(eq(mcpOauthGrants.id, grantId));
  });
}

type McpTokenInsert = {
  grantId: string;
  tokenHash: string;
  kind: "access" | "refresh";
  scopes: readonly McpScope[];
  audience: string;
  codeChallenge?: string | null;
  codeChallengeMethod?: string | null;
  familyId?: string | null;
  expiresAt: Date;
};

function mcpTokenInsertValues(input: McpTokenInsert) {
  return {
    grantId: input.grantId,
    tokenHash: input.tokenHash,
    kind: input.kind,
    scopes: serializeMcpScopes(input.scopes),
    audience: input.audience,
    codeChallenge: input.codeChallenge ?? null,
    codeChallengeMethod: input.codeChallengeMethod ?? null,
    familyId: input.familyId ?? null,
    expiresAt: input.expiresAt,
  };
}

async function insertMcpTokenOn(
  db: CaptainDb,
  input: McpTokenInsert,
): Promise<void> {
  await db.insert(mcpOauthTokens).values(mcpTokenInsertValues(input));
}

/** Store a freshly issued token. Only the hash is persisted. */
export async function insertMcpToken(input: McpTokenInsert): Promise<void> {
  await withServiceDb(async (db) => {
    await insertMcpTokenOn(db, input);
  });
}

/**
 * Look up a token by its raw value. The hash is computed and matched against
 * stored hashes.
 *
 * Returns null when the token is unknown, expired, revoked, or its grant was
 * revoked. The caller treats every one of those as "no access".
 */
export async function findMcpTokenByRaw(
  raw: string,
): Promise<McpIssuedToken | null> {
  const tokenHash = hashMcpToken(raw);
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        token: mcpOauthTokens,
        grantId: mcpOauthGrants.id,
        grantUserId: mcpOauthGrants.userId,
        grantClientId: mcpOauthGrants.clientId,
        grantScopes: mcpOauthGrants.scopes,
        grantIncludeArt9: mcpOauthGrants.includeArt9,
        grantArt9ConsentedAt: mcpOauthGrants.art9ConsentedAt,
        grantArt9WithdrawnAt: mcpOauthGrants.art9WithdrawnAt,
        grantRevokedAt: mcpOauthGrants.revokedAt,
      })
      .from(mcpOauthTokens)
      .innerJoin(mcpOauthGrants, eq(mcpOauthGrants.id, mcpOauthTokens.grantId))
      .where(eq(mcpOauthTokens.tokenHash, tokenHash))
      .limit(1);
    if (!row) return null;
    if (row.token.revokedAt) return null;
    if (row.token.expiresAt.getTime() <= Date.now()) return null;
    if (row.grantRevokedAt) return null;
    return {
      id: row.token.id,
      grantId: row.grantId,
      kind: row.token.kind as "access" | "refresh",
      scopes: parseMcpScopes(row.token.scopes),
      audience: row.token.audience,
      codeChallenge: row.token.codeChallenge,
      codeChallengeMethod: row.token.codeChallengeMethod,
      familyId: row.token.familyId,
      expiresAt: row.token.expiresAt,
      userId: row.grantUserId,
      clientId: row.grantClientId,
      includeArt9: mcpArt9ConsentActive({
        includeArt9: row.grantIncludeArt9,
        consentedAt: row.grantArt9ConsentedAt,
        withdrawnAt: row.grantArt9WithdrawnAt,
        revokedAt: row.grantRevokedAt,
      }),
    };
  });
}

/** Revoke a single token by its raw value. */
export async function revokeMcpTokenByRaw(raw: string): Promise<boolean> {
  const tokenHash = hashMcpToken(raw);
  return withServiceDb(async (db) => {
    const deleted = await db
      .update(mcpOauthTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(mcpOauthTokens.tokenHash, tokenHash),
          isNull(mcpOauthTokens.revokedAt),
        ),
      )
      .returning({ id: mcpOauthTokens.id });
    return deleted.length > 0;
  });
}

/**
 * Revoke one live token row. The `revoked_at` guard makes the update the
 * race: two callers can both see the row, and only the update that returns
 * this id continues.
 */
export async function revokeMcpTokenById(id: string): Promise<boolean> {
  return withServiceDb(async (db) => {
    const revoked = await db
      .update(mcpOauthTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(mcpOauthTokens.id, id), isNull(mcpOauthTokens.revokedAt)))
      .returning({ id: mcpOauthTokens.id });
    return revoked.length === 1;
  });
}

export type McpCodeExchangeResult =
  | { ok: true; scopes: McpScope[] }
  | { ok: false; reason: "used" | "grant_revoked" };

/**
 * Burn an authorization code and insert the access and refresh rows.
 *
 * One transaction. A failed insert rolls the burn back, so the client can
 * present the same code again. A missing grant still burns the code.
 */
export async function commitMcpCodeExchange(input: {
  codeId: string;
  grantId: string;
  audience: string;
  accessTokenHash: string;
  refreshTokenHash: string;
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
  familyId: string;
}): Promise<McpCodeExchangeResult> {
  return withServiceDbTransaction(async (db) => {
    const [code] = await db
      .select()
      .from(mcpOauthTokens)
      .where(eq(mcpOauthTokens.id, input.codeId))
      .limit(1);
    if (
      code?.kind !== "access" ||
      code.revokedAt ||
      code.grantId !== input.grantId ||
      code.expiresAt.getTime() <= Date.now()
    ) {
      return { ok: false, reason: "used" };
    }

    const claimed = await db
      .update(mcpOauthTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(mcpOauthTokens.id, code.id), isNull(mcpOauthTokens.revokedAt)),
      )
      .returning({ id: mcpOauthTokens.id });
    if (claimed.length !== 1) return { ok: false, reason: "used" };

    const [grant] = await db
      .select()
      .from(mcpOauthGrants)
      .where(eq(mcpOauthGrants.id, code.grantId))
      .limit(1);
    if (!grant || grant.revokedAt) {
      return { ok: false, reason: "grant_revoked" };
    }

    const scopes = intersectGrantedMcpScopes(code.scopes, grant.scopes);
    await insertMcpTokenOn(db, {
      grantId: grant.id,
      tokenHash: input.accessTokenHash,
      kind: "access",
      scopes,
      audience: input.audience,
      expiresAt: input.accessExpiresAt,
      familyId: input.familyId,
    });
    await insertMcpTokenOn(db, {
      grantId: grant.id,
      tokenHash: input.refreshTokenHash,
      kind: "refresh",
      scopes,
      audience: input.audience,
      expiresAt: input.refreshExpiresAt,
      familyId: input.familyId,
    });
    return { ok: true, scopes };
  });
}

export type McpRefreshRotationResult =
  | { ok: true; scopes: McpScope[] }
  | { ok: false; reason: "invalid" | "wrong_client" };

/**
 * Rotate a refresh token: revoke the presented row and insert the new
 * access and refresh rows in the same transaction. A failed insert rolls
 * the revoke back, so the client can retry the same refresh token.
 *
 * A replay of an already rotated token kills the family. A lost claim is a
 * concurrent rotation, not a replay: killing the family here would revoke
 * the winner's new tokens.
 */
export async function rotateMcpRefreshToken(input: {
  raw: string;
  clientId: string;
  audience: string;
  accessTokenHash: string;
  refreshTokenHash: string;
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
}): Promise<McpRefreshRotationResult> {
  return withServiceDbTransaction(async (db) => {
    const [row] = await db
      .select({
        token: mcpOauthTokens,
        clientId: mcpOauthGrants.clientId,
        grantScopes: mcpOauthGrants.scopes,
        grantGrantedAt: mcpOauthGrants.grantedAt,
        grantRevokedAt: mcpOauthGrants.revokedAt,
      })
      .from(mcpOauthTokens)
      .innerJoin(mcpOauthGrants, eq(mcpOauthGrants.id, mcpOauthTokens.grantId))
      .where(eq(mcpOauthTokens.tokenHash, hashMcpToken(input.raw)))
      .limit(1);
    if (row?.token.kind !== "refresh") {
      return { ok: false, reason: "invalid" };
    }
    if (row.token.revokedAt) {
      if (row.token.familyId) {
        await db
          .update(mcpOauthTokens)
          .set({ revokedAt: new Date() })
          .where(eq(mcpOauthTokens.familyId, row.token.familyId));
      }
      return { ok: false, reason: "invalid" };
    }
    if (row.token.expiresAt.getTime() <= Date.now()) {
      return { ok: false, reason: "invalid" };
    }
    if (row.grantRevokedAt) return { ok: false, reason: "invalid" };
    if (row.clientId !== input.clientId) {
      return { ok: false, reason: "wrong_client" };
    }
    const grantCap = row.grantGrantedAt.getTime() + MCP_MAX_GRANT_AGE_MS;
    if (Date.now() >= grantCap) {
      return { ok: false, reason: "invalid" };
    }

    const claimed = await db
      .update(mcpOauthTokens)
      .set({ revokedAt: new Date(), rotatedAt: new Date() })
      .where(
        and(
          eq(mcpOauthTokens.id, row.token.id),
          isNull(mcpOauthTokens.revokedAt),
        ),
      )
      .returning({ id: mcpOauthTokens.id });
    if (claimed.length !== 1) return { ok: false, reason: "invalid" };

    const scopes = intersectGrantedMcpScopes(row.token.scopes, row.grantScopes);
    const refreshExpiresAt = new Date(
      Math.min(input.refreshExpiresAt.getTime(), grantCap),
    );
    await insertMcpTokenOn(db, {
      grantId: row.token.grantId,
      tokenHash: input.accessTokenHash,
      kind: "access",
      scopes,
      audience: input.audience,
      expiresAt: input.accessExpiresAt,
      familyId: row.token.familyId,
    });
    await insertMcpTokenOn(db, {
      grantId: row.token.grantId,
      tokenHash: input.refreshTokenHash,
      kind: "refresh",
      scopes,
      audience: input.audience,
      expiresAt: refreshExpiresAt,
      familyId: row.token.familyId,
    });
    return { ok: true, scopes };
  });
}

/** Issue a new access token row for a grant. */
export async function issueMcpAccessToken(input: {
  grantId: string;
  tokenHash: string;
  scopes: readonly McpScope[];
  audience: string;
  expiresAt: Date;
  familyId?: string | null;
}): Promise<void> {
  await insertMcpToken({
    grantId: input.grantId,
    tokenHash: input.tokenHash,
    kind: "access",
    scopes: input.scopes,
    audience: input.audience,
    expiresAt: input.expiresAt,
    familyId: input.familyId ?? null,
  });
}

/** Count live (non-revoked, non-expired) tokens for a grant. */
export async function countLiveMcpTokens(grantId: string): Promise<number> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(mcpOauthTokens)
      .where(
        and(
          eq(mcpOauthTokens.grantId, grantId),
          isNull(mcpOauthTokens.revokedAt),
          gt(mcpOauthTokens.expiresAt, new Date()),
        ),
      );
    return row?.count ?? 0;
  });
}

/** Re-export for callers that only need the PKCE check. */
export { verifyMcpPkceChallenge };
