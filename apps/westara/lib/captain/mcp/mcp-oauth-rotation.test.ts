import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type TokenRow = {
  id: string;
  grantId: string;
  tokenHash: string;
  kind: string;
  scopes: string;
  audience: string;
  familyId: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  rotatedAt: Date | null;
  codeChallenge: string | null;
  codeChallengeMethod: string | null;
};

type GrantRow = {
  id: string;
  clientId: string;
  scopes: string;
  revokedAt: Date | null;
  grantedAt: Date;
};

const harness = vi.hoisted(() => {
  const state = {
    mode: "rotate" as "rotate" | "exchange" | "list",
    presentedId: "refresh-1",
    loseClaim: false,
    failInsertAt: 0,
    inserts: 0,
    selects: 0,
    listAttempts: 0,
    listError: null as Error | null,
    tokens: [] as TokenRow[],
    grant: null as GrantRow | null,
  };
  const calls = { service: 0, tx: 0 };

  function cloneToken(row: TokenRow): TokenRow {
    return {
      ...row,
      expiresAt: new Date(row.expiresAt),
      revokedAt: row.revokedAt ? new Date(row.revokedAt) : null,
      rotatedAt: row.rotatedAt ? new Date(row.rotatedAt) : null,
    };
  }

  function presented(): TokenRow | null {
    return state.tokens.find((row) => row.id === state.presentedId) ?? null;
  }

  function rowsForSelect(): unknown[] {
    state.selects += 1;
    if (state.mode === "rotate") {
      const token = presented();
      if (!token || !state.grant) return [];
      return [
        {
          token,
          clientId: state.grant.clientId,
          grantScopes: state.grant.scopes,
          grantGrantedAt: state.grant.grantedAt,
          grantRevokedAt: state.grant.revokedAt,
        },
      ];
    }
    if (state.selects % 2 === 1) {
      const token = presented();
      return token ? [token] : [];
    }
    return state.grant ? [state.grant] : [];
  }

  function claim(patch: {
    revokedAt?: Date;
    rotatedAt?: Date;
  }): { id: string }[] {
    if (state.loseClaim) return [];
    const token = presented();
    if (!token || token.revokedAt) return [];
    token.revokedAt = patch.revokedAt ?? new Date();
    token.rotatedAt = patch.rotatedAt ?? null;
    return [{ id: token.id }];
  }

  function killFamily(): void {
    const token = presented();
    if (!token?.familyId) return;
    const revokedAt = new Date();
    for (const row of state.tokens) {
      if (row.familyId === token.familyId) row.revokedAt = revokedAt;
    }
  }

  function makeDb() {
    return {
      select() {
        const chain = {
          from: () => chain,
          innerJoin: () => chain,
          where: () => chain,
          limit: () => Promise.resolve(rowsForSelect()),
          // biome-ignore lint/suspicious/noThenProperty: query builder fake
          then(
            onOk: (value: unknown) => unknown,
            onErr?: (err: unknown) => unknown,
          ) {
            return Promise.resolve(rowsForSelect()).then(onOk, onErr);
          },
        };
        if (state.mode === "list") {
          return {
            from() {
              state.listAttempts += 1;
              if (state.listAttempts === 1 && state.listError) {
                return Promise.reject(state.listError);
              }
              return Promise.resolve([
                {
                  clientId: "cursor",
                  clientName: "Cursor",
                  displayName: "Cursor",
                  redirectUris: ["http://localhost:8787/callback"],
                },
              ]);
            },
          };
        }
        return chain;
      },
      update() {
        let patch: { revokedAt?: Date; rotatedAt?: Date } = {};
        return {
          set(value: { revokedAt?: Date; rotatedAt?: Date }) {
            patch = value;
            return this;
          },
          where() {
            return {
              returning: () => Promise.resolve(claim(patch)),
              // biome-ignore lint/suspicious/noThenProperty: query builder fake
              then(
                onOk: (value: unknown) => unknown,
                onErr?: (err: unknown) => unknown,
              ) {
                killFamily();
                return Promise.resolve([]).then(onOk, onErr);
              },
            };
          },
        };
      },
      insert() {
        return {
          values(row: TokenRow) {
            state.inserts += 1;
            if (state.failInsertAt === state.inserts) {
              throw Object.assign(new Error("insert failed"), {
                cause: { code: "08006" },
              });
            }
            state.tokens.push({
              id: `issued-${state.inserts}`,
              grantId: row.grantId,
              tokenHash: row.tokenHash,
              kind: row.kind,
              scopes: row.scopes,
              audience: row.audience,
              familyId: row.familyId,
              expiresAt: row.expiresAt,
              revokedAt: null,
              rotatedAt: null,
              codeChallenge: row.codeChallenge ?? null,
              codeChallengeMethod: row.codeChallengeMethod ?? null,
            });
            return Promise.resolve();
          },
        };
      },
    };
  }

  return {
    state,
    calls,
    cloneToken,
    makeDb,
    async withServiceDb<T>(fn: (db: ReturnType<typeof makeDb>) => Promise<T>) {
      calls.service += 1;
      return fn(makeDb());
    },
    async withServiceDbTransaction<T>(
      fn: (db: ReturnType<typeof makeDb>) => Promise<T>,
    ) {
      calls.tx += 1;
      const tokens = state.tokens.map(cloneToken);
      const grant = state.grant ? { ...state.grant } : null;
      try {
        return await fn(makeDb());
      } catch (err) {
        state.tokens = tokens;
        state.grant = grant;
        throw err;
      }
    },
  };
});

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => Promise<unknown>) =>
    harness.withServiceDb(fn),
  withServiceDbTransaction: (fn: (db: unknown) => Promise<unknown>) =>
    harness.withServiceDbTransaction(fn),
}));

import {
  commitMcpCodeExchange,
  listMcpOauthClients,
  rotateMcpRefreshToken,
} from "@/lib/captain/mcp/mcp-oauth-store";

const FAMILY = "11111111-1111-4111-8111-111111111111";
const GRANT = "22222222-2222-4222-8222-222222222222";

function liveRefresh(): TokenRow {
  return {
    id: "refresh-1",
    grantId: GRANT,
    tokenHash: "hash-refresh",
    kind: "refresh",
    scopes: "budget.summary.read",
    audience: "http://localhost:3003/api/mcp",
    familyId: FAMILY,
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    rotatedAt: null,
    codeChallenge: null,
    codeChallengeMethod: null,
  };
}

function liveCode(): TokenRow {
  return {
    ...liveRefresh(),
    id: "code-1",
    kind: "access",
    tokenHash: "hash-code",
    familyId: null,
    codeChallenge: "challenge",
    codeChallengeMethod: "S256",
  };
}

function liveGrant(): GrantRow {
  return {
    id: GRANT,
    clientId: "cursor",
    scopes: "budget.summary.read",
    revokedAt: null,
    grantedAt: new Date(),
  };
}

describe("mcp OAuth token writes", () => {
  beforeEach(() => {
    harness.state.mode = "rotate";
    harness.state.presentedId = "refresh-1";
    harness.state.loseClaim = false;
    harness.state.failInsertAt = 0;
    harness.state.inserts = 0;
    harness.state.selects = 0;
    harness.state.listAttempts = 0;
    harness.state.listError = null;
    harness.state.tokens = [harness.cloneToken(liveRefresh())];
    harness.state.grant = liveGrant();
    harness.calls.service = 0;
    harness.calls.tx = 0;
  });

  it("rolls a refresh rotation back when the new refresh insert throws", async () => {
    harness.state.failInsertAt = 2;
    await expect(
      rotateMcpRefreshToken({
        raw: "refresh-raw",
        clientId: "cursor",
        audience: "http://localhost:3003/api/mcp",
        accessTokenHash: "a".repeat(64),
        refreshTokenHash: "b".repeat(64),
        accessExpiresAt: new Date(Date.now() + 3_600_000),
        refreshExpiresAt: new Date(Date.now() + 86_400_000),
      }),
    ).rejects.toThrow("insert failed");
    expect(harness.calls.tx).toBe(1);
    expect(harness.calls.service).toBe(0);
    expect(harness.state.tokens).toEqual([
      expect.objectContaining({ id: "refresh-1", revokedAt: null }),
    ]);
  });

  it("revokes the old refresh and inserts both new rows in one transaction", async () => {
    const result = await rotateMcpRefreshToken({
      raw: "refresh-raw",
      clientId: "cursor",
      audience: "http://localhost:3003/api/mcp",
      accessTokenHash: "a".repeat(64),
      refreshTokenHash: "b".repeat(64),
      accessExpiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(result).toEqual({ ok: true, scopes: ["budget.summary.read"] });
    expect(harness.calls.service).toBe(0);
    expect(harness.state.tokens.map((row) => row.kind)).toEqual([
      "refresh",
      "access",
      "refresh",
    ]);
    expect(harness.state.tokens[0]?.revokedAt).toBeInstanceOf(Date);
    expect(harness.state.tokens.slice(1).map((row) => row.familyId)).toEqual([
      FAMILY,
      FAMILY,
    ]);
  });

  it("kills the family when a rotated refresh is presented again", async () => {
    harness.state.tokens = [
      { ...liveRefresh(), revokedAt: new Date() },
      {
        ...liveRefresh(),
        id: "access-1",
        kind: "access",
        tokenHash: "hash-access",
      },
    ];
    const result = await rotateMcpRefreshToken({
      raw: "refresh-raw",
      clientId: "cursor",
      audience: "http://localhost:3003/api/mcp",
      accessTokenHash: "a".repeat(64),
      refreshTokenHash: "b".repeat(64),
      accessExpiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(result).toEqual({ ok: false, reason: "invalid" });
    expect(harness.state.inserts).toBe(0);
    expect(harness.state.tokens.every((row) => row.revokedAt)).toBe(true);
  });

  it("does not kill the family when a concurrent rotation wins the claim", async () => {
    harness.state.loseClaim = true;
    harness.state.tokens.push({
      ...liveRefresh(),
      id: "access-1",
      kind: "access",
      tokenHash: "hash-access",
    });
    const result = await rotateMcpRefreshToken({
      raw: "refresh-raw",
      clientId: "cursor",
      audience: "http://localhost:3003/api/mcp",
      accessTokenHash: "a".repeat(64),
      refreshTokenHash: "b".repeat(64),
      accessExpiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(result).toEqual({ ok: false, reason: "invalid" });
    expect(harness.state.inserts).toBe(0);
    expect(harness.state.tokens.every((row) => row.revokedAt == null)).toBe(
      true,
    );
  });

  it("leaves a code usable when issuing the refresh token throws", async () => {
    harness.state.mode = "exchange";
    harness.state.presentedId = "code-1";
    harness.state.tokens = [liveCode()];
    harness.state.failInsertAt = 2;
    await expect(
      commitMcpCodeExchange({
        codeId: "code-1",
        grantId: GRANT,
        audience: "http://localhost:3003/api/mcp",
        accessTokenHash: "a".repeat(64),
        refreshTokenHash: "b".repeat(64),
        accessExpiresAt: new Date(Date.now() + 3_600_000),
        refreshExpiresAt: new Date(Date.now() + 86_400_000),
        familyId: FAMILY,
      }),
    ).rejects.toThrow("insert failed");
    expect(harness.calls.service).toBe(0);
    expect(harness.state.tokens).toEqual([
      expect.objectContaining({ id: "code-1", revokedAt: null }),
    ]);
  });

  it("burns the code when the grant is already revoked", async () => {
    harness.state.mode = "exchange";
    harness.state.presentedId = "code-1";
    harness.state.tokens = [liveCode()];
    harness.state.grant = { ...liveGrant(), revokedAt: new Date() };
    const result = await commitMcpCodeExchange({
      codeId: "code-1",
      grantId: GRANT,
      audience: "http://localhost:3003/api/mcp",
      accessTokenHash: "a".repeat(64),
      refreshTokenHash: "b".repeat(64),
      accessExpiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 86_400_000),
      familyId: FAMILY,
    });
    expect(result).toEqual({ ok: false, reason: "grant_revoked" });
    expect(harness.state.inserts).toBe(0);
    expect(harness.state.tokens[0]?.revokedAt).toBeInstanceOf(Date);
  });

  it("keeps the code scopes when the live grant is wider", async () => {
    harness.state.mode = "exchange";
    harness.state.presentedId = "code-1";
    harness.state.tokens = [liveCode()];
    harness.state.grant = {
      ...liveGrant(),
      scopes: "budget.summary.read wealth.holdings.read",
    };
    const result = await commitMcpCodeExchange({
      codeId: "code-1",
      grantId: GRANT,
      audience: "http://localhost:3003/api/mcp",
      accessTokenHash: "a".repeat(64),
      refreshTokenHash: "b".repeat(64),
      accessExpiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 86_400_000),
      familyId: FAMILY,
    });
    expect(result).toEqual({ ok: true, scopes: ["budget.summary.read"] });
  });

  it("narrows a refresh to the live grant", async () => {
    harness.state.tokens = [
      {
        ...liveRefresh(),
        scopes: "budget.summary.read wealth.holdings.read",
      },
    ];
    const result = await rotateMcpRefreshToken({
      raw: "refresh-raw",
      clientId: "cursor",
      audience: "http://localhost:3003/api/mcp",
      accessTokenHash: "a".repeat(64),
      refreshTokenHash: "b".repeat(64),
      accessExpiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(result).toEqual({ ok: true, scopes: ["budget.summary.read"] });
  });

  it("kills the family when a revoked refresh is past its own expiry", async () => {
    harness.state.tokens = [
      {
        ...liveRefresh(),
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() - 1_000),
      },
      {
        ...liveRefresh(),
        id: "access-1",
        kind: "access",
        tokenHash: "hash-access",
      },
    ];
    const result = await rotateMcpRefreshToken({
      raw: "refresh-raw",
      clientId: "cursor",
      audience: "http://localhost:3003/api/mcp",
      accessTokenHash: "a".repeat(64),
      refreshTokenHash: "b".repeat(64),
      accessExpiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(result).toEqual({ ok: false, reason: "invalid" });
    expect(harness.state.inserts).toBe(0);
    expect(harness.state.tokens.every((row) => row.revokedAt)).toBe(true);
  });

  it("refuses a refresh once the grant is older than 90 days", async () => {
    harness.state.grant = {
      ...liveGrant(),
      grantedAt: new Date(Date.now() - 91 * 24 * 60 * 60 * 1000),
    };
    const result = await rotateMcpRefreshToken({
      raw: "refresh-raw",
      clientId: "cursor",
      audience: "http://localhost:3003/api/mcp",
      accessTokenHash: "a".repeat(64),
      refreshTokenHash: "b".repeat(64),
      accessExpiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    });
    expect(result).toEqual({ ok: false, reason: "invalid" });
    expect(harness.state.inserts).toBe(0);
  });

  it("clamps the new refresh to the grant cap", async () => {
    const grantedAt = new Date(Date.now() - 80 * 24 * 60 * 60 * 1000);
    harness.state.grant = { ...liveGrant(), grantedAt };
    const result = await rotateMcpRefreshToken({
      raw: "refresh-raw",
      clientId: "cursor",
      audience: "http://localhost:3003/api/mcp",
      accessTokenHash: "a".repeat(64),
      refreshTokenHash: "b".repeat(64),
      accessExpiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    });
    expect(result.ok).toBe(true);
    const issued = harness.state.tokens.find(
      (row) => row.kind === "refresh" && row.id !== "refresh-1",
    );
    const cap = grantedAt.getTime() + 90 * 24 * 60 * 60 * 1000;
    expect(issued?.expiresAt.getTime()).toBe(cap);
  });

  it("retries the client list once on a serialization failure", async () => {
    harness.state.mode = "list";
    harness.state.listError = Object.assign(new Error("could not serialize"), {
      cause: { code: "40001" },
    });
    const clients = await listMcpOauthClients();
    expect(harness.state.listAttempts).toBe(2);
    expect(clients).toEqual([expect.objectContaining({ clientId: "cursor" })]);
  });

  it("does not retry the client list when the table is missing", async () => {
    harness.state.mode = "list";
    harness.state.listError = Object.assign(new Error("Failed query"), {
      cause: { code: "42P01" },
    });
    await expect(listMcpOauthClients()).rejects.toThrow("Failed query");
    expect(harness.state.listAttempts).toBe(1);
  });
});
