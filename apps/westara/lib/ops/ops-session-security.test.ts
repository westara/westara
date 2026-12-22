import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const withServiceDb = vi.fn();
const withServiceDbTransaction = vi.fn();
const revokeOtherCaptainSessionsInTx = vi.fn();
const insertOperatorAudit = vi.fn();
const invalidateUserTokenVersionCache = vi.fn();

vi.mock("@/lib/db", () => ({
  withServiceDb: (...args: unknown[]) => withServiceDb(...args),
  withServiceDbTransaction: (...args: unknown[]) =>
    withServiceDbTransaction(...args),
}));

vi.mock("@/lib/auth/captain-sessions", () => ({
  revokeOtherCaptainSessionsInTx: (...args: unknown[]) =>
    revokeOtherCaptainSessionsInTx(...args),
}));

vi.mock("@/lib/auth/token-version", () => ({
  invalidateUserTokenVersionCache: (...args: unknown[]) =>
    invalidateUserTokenVersionCache(...args),
}));

vi.mock("@/lib/cron/cron-run-audit", () => ({
  getLatestCronRun: vi.fn(),
}));

vi.mock("@/lib/ops/operator-audit", () => ({
  insertOperatorAudit: (...args: unknown[]) => insertOperatorAudit(...args),
}));

import { revokeAllHouseholdUserSessions } from "@/lib/ops/ops-session-security";

const USER = "11111111-1111-4111-8111-111111111111";
const HOUSEHOLD = "22222222-2222-4222-8222-222222222222";
const tx = { id: "revoke-tx" };

function chain(result: unknown) {
  const self: unknown = new Proxy(function chainProxy() {}, {
    get(_target, prop) {
      if (prop === "then") {
        return (
          onFulfilled: (value: unknown) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) => Promise.resolve(result).then(onFulfilled, onRejected);
      }
      return () => self;
    },
    apply() {
      return self;
    },
  });
  return self;
}

function memberDb(ownerId: string, memberIds: string[]) {
  let selects = 0;
  return {
    select: () => {
      selects += 1;
      if (selects === 1) return chain(ownerId ? [{ ownerId }] : []);
      return chain(memberIds.map((userId) => ({ userId })));
    },
  };
}

describe("revokeAllHouseholdUserSessions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withServiceDb.mockImplementation(async (fn: (db: unknown) => unknown) =>
      fn(memberDb(USER, [])),
    );
    withServiceDbTransaction.mockImplementation(
      async (fn: (db: unknown) => unknown) => fn(tx),
    );
    revokeOtherCaptainSessionsInTx.mockResolvedValue({ tokenVersion: 4 });
    insertOperatorAudit.mockResolvedValue(undefined);
  });

  it("writes the revoke and the audit on the same transaction", async () => {
    const txSelect = vi.fn(() => chain([{ value: 2 }]));
    const liveTx = { id: "live", select: txSelect };
    withServiceDbTransaction.mockImplementation(
      async (fn: (db: unknown) => unknown) => fn(liveTx),
    );

    const result = await revokeAllHouseholdUserSessions({
      householdId: HOUSEHOLD,
      userId: USER,
      audit: {
        actorUserId: "staff-1",
        reason: "Sicherheitsfall Kontoübernahme",
      },
    });

    expect(result).toEqual({ revokedTokenVersion: 4, revokedCount: 2 });
    expect(revokeOtherCaptainSessionsInTx).toHaveBeenCalledWith(liveTx, {
      userId: USER,
      keepSid: null,
    });
    expect(insertOperatorAudit).toHaveBeenCalledWith(
      liveTx,
      expect.objectContaining({
        actorUserId: "staff-1",
        action: "ops.tenant_sessions_revoked",
        entityType: "user",
        entityId: USER,
        metadata: {
          householdId: HOUSEHOLD,
          reason: "Sicherheitsfall Kontoübernahme",
          revokedCount: 2,
          tokenVersion: 4,
        },
      }),
    );
    expect(
      revokeOtherCaptainSessionsInTx.mock.invocationCallOrder[0],
    ).toBeLessThan(insertOperatorAudit.mock.invocationCallOrder[0] ?? 0);
    expect(invalidateUserTokenVersionCache).toHaveBeenCalledWith(USER);
  });

  it("does not keep the revoke when the audit insert throws", async () => {
    let committed = false;
    withServiceDbTransaction.mockImplementation(
      async (fn: (db: unknown) => unknown) => {
        try {
          const value = await fn({ select: () => chain([{ value: 2 }]) });
          committed = true;
          return value;
        } catch (error) {
          committed = false;
          throw error;
        }
      },
    );
    insertOperatorAudit.mockRejectedValue(new Error("audit down"));

    await expect(
      revokeAllHouseholdUserSessions({
        householdId: HOUSEHOLD,
        userId: USER,
        audit: { actorUserId: "staff-1", reason: "Sicherheitsfall" },
      }),
    ).rejects.toThrow("audit down");
    expect(committed).toBe(false);
    expect(invalidateUserTokenVersionCache).not.toHaveBeenCalled();
  });

  it("does not revoke a user outside the household", async () => {
    withServiceDb.mockImplementation(async (fn: (db: unknown) => unknown) =>
      fn(memberDb("33333333-3333-4333-8333-333333333333", [])),
    );
    const result = await revokeAllHouseholdUserSessions({
      householdId: HOUSEHOLD,
      userId: USER,
      audit: { actorUserId: "staff-1", reason: "Sicherheitsfall" },
    });
    expect(result).toBeNull();
    expect(withServiceDbTransaction).not.toHaveBeenCalled();
    expect(insertOperatorAudit).not.toHaveBeenCalled();
  });
});
