import { beforeEach, describe, expect, it, vi } from "vitest";

/** Results the fake DB hands out, one per awaited query, in order. */
const results: unknown[][] = [];
const inserts: unknown[] = [];
/** Operation log: lock / select / update / insert, tagged tx or no-tx. */
const ops: string[] = [];

function fakeDb(inTx: boolean) {
  const tag = inTx ? "tx" : "db";
  const chain: Record<string, unknown> = {};
  for (const m of ["from", "innerJoin", "where", "limit", "set", "returning"]) {
    chain[m] = () => chain;
  }
  chain.select = () => {
    ops.push(`${tag}:select`);
    return chain;
  };
  chain.update = () => {
    ops.push(`${tag}:update`);
    return chain;
  };
  chain.execute = async (query: { queryChunks?: unknown[] }) => {
    const text = JSON.stringify(query?.queryChunks ?? query);
    ops.push(
      text.includes("pg_advisory_xact_lock") ? `${tag}:lock` : `${tag}:execute`,
    );
    lockKeys.push(text);
    return [];
  };
  chain.insert = () => ({
    values: (row: unknown) => {
      ops.push(`${tag}:insert`);
      inserts.push(row);
      const inserted = {
        returning: async () => [{ id: "inv-new" }],
        // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
        then: (resolve: (v: unknown) => unknown) => resolve(undefined),
      };
      return inserted;
    },
  });
  // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
  chain.then = (resolve: (v: unknown) => unknown) =>
    resolve(results.shift() ?? []);
  return chain;
}
const lockKeys: string[] = [];

vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => unknown) => fn(fakeDb(false)),
  withServiceDbTransaction: async (fn: (db: unknown) => unknown) =>
    fn(fakeDb(true)),
  withUserDb: async (_u: string, fn: (db: unknown) => unknown) =>
    fn(fakeDb(false)),
}));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => false,
  isSaaS: () => true,
}));
vi.mock("@/lib/auth/household-invite-email", () => ({
  sendHouseholdInviteEmail: vi.fn(),
  canSendHouseholdInviteEmail: () => true,
  buildHouseholdInviteUrl: (token: string) =>
    `https://app.westara.io/invite/${token}`,
}));
vi.mock("@/lib/household/access", () => ({
  assertCanManageMembers: vi.fn(async () => "owner"),
  HouseholdAccessError: class extends Error {},
}));
vi.mock("@/lib/entitlements/enforce", () => ({
  assertHouseholdFeature: vi.fn(async () => {}),
  assertHouseholdQuota: vi.fn(async () => {
    throw new Error("STOP_AFTER_QUOTA");
  }),
  entitlementHttpStatus: (error: { code: string }) =>
    error.code === "QUOTA_EXCEEDED" ? 429 : 403,
}));

import { EntitlementError } from "@/lib/entitlements/access";
import { assertHouseholdQuota } from "@/lib/entitlements/enforce";
import { assertCanManageMembers } from "@/lib/household/access";
import { HouseholdMemberError } from "@/lib/household/household-member-error";
import {
  countSeatHoldingInvites,
  inviteHoldsSeat,
} from "@/lib/household/household-seats-shared";
import {
  acceptHouseholdInvite,
  createHouseholdInvite,
  HouseholdInviteError,
  mapHouseholdServiceError,
} from "@/lib/household/invites";

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  results.length = 0;
  inserts.length = 0;
  ops.length = 0;
  lockKeys.length = 0;
  vi.mocked(assertHouseholdQuota).mockClear();
});

describe("expired invites do not count as seats", () => {
  it("pure predicate: only pending, unexpired invites hold a seat", () => {
    const now = new Date("2026-09-27T12:00:00Z");
    const live = { expiresAt: new Date(now.getTime() + DAY) };
    const expired = { expiresAt: new Date(now.getTime() - 1) };
    const exactlyNow = { expiresAt: now.toISOString() };
    expect(inviteHoldsSeat(live, now)).toBe(true);
    expect(inviteHoldsSeat(expired, now)).toBe(false);
    expect(inviteHoldsSeat(exactlyNow, now)).toBe(false);
    expect(inviteHoldsSeat({ ...live, acceptedAt: now }, now)).toBe(false);
    expect(inviteHoldsSeat({ ...live, revokedAt: now }, now)).toBe(false);
    expect(countSeatHoldingInvites([live, expired, exactlyNow], now)).toBe(1);
  });

  it("invite seat check ignores an expired invite (5 members + 1 expired → 5 used)", async () => {
    const now = Date.now();
    results.push(
      [], // tx: existing member by email → none
      [], // tx: duplicate pending invite → none
      [{ count: 5 }], // tx: members
      // tx: pending invites (defensive filter drops the expired one)
      [{ id: "inv-old", expiresAt: new Date(now - DAY), acceptedAt: null }],
    );
    await expect(
      createHouseholdInvite({
        actorUserId: "owner",
        householdId: "hh-1",
        email: "new@example.com",
        role: "member",
      }),
    ).rejects.toThrow("STOP_AFTER_QUOTA");
    expect(assertHouseholdQuota).toHaveBeenCalledWith(
      "owner",
      "hh-1",
      "max_household_members",
      5,
      1,
    );
    expect(inserts).toHaveLength(0);
  });
});

describe("seat checks run under a per-household lock inside the transaction", () => {
  it("create: lock → member/duplicate → count → quota → insert, all in the transaction", async () => {
    vi.mocked(assertHouseholdQuota).mockImplementationOnce(async () => {
      ops.push("quota");
    });
    results.push(
      [], // tx: member by email
      [], // tx: duplicate
      [{ count: 2 }], // tx: members
      [{ id: "inv-live", expiresAt: new Date(Date.now() + DAY) }], // tx: invites
      [{ name: "Family" }], // tx: household name
      [{ displayName: "Owner" }], // tx: inviter
    );
    await expect(
      createHouseholdInvite({
        actorUserId: "owner",
        householdId: "hh-1",
        email: "new@example.com",
        role: "member",
      }),
    ).resolves.toEqual({ inviteId: "inv-new", emailSent: true });
    const txOps = ops.filter((op) => op.startsWith("tx:") || op === "quota");
    expect(txOps).toEqual([
      "tx:lock",
      "tx:select",
      "tx:select",
      "tx:select",
      "tx:select",
      "quota",
      "tx:select",
      "tx:select",
      "tx:insert",
    ]);
    expect(ops.filter((op) => op.startsWith("db:"))).toHaveLength(0);
    expect(lockKeys[0]).toContain("household-seats:hh-1");
    expect(assertHouseholdQuota).toHaveBeenCalledWith(
      "owner",
      "hh-1",
      "max_household_members",
      3,
      1,
    );
  });

  it("accept: lock → count (excluding this invite) → quota → claim → insert", async () => {
    vi.mocked(assertHouseholdQuota).mockImplementationOnce(async () => {
      ops.push("quota");
    });
    const future = new Date(Date.now() + DAY);
    results.push(
      [
        {
          id: "inv-1",
          email: "b@example.com",
          householdId: "hh-1",
          invitedBy: "owner",
          role: "member",
        },
      ],
      [], // existing membership
      [{ count: 4 }], // tx: members
      [
        { id: "inv-1", expiresAt: future },
        { id: "inv-2", expiresAt: future },
      ], // tx: pending invites
      [{ id: "inv-1" }], // tx: claim
      [{ name: "Family" }], // tx: household name
    );
    await acceptHouseholdInvite({
      userId: "user-b",
      userEmail: "b@example.com",
      token: "tok",
    });
    const txOps = ops.filter((op) => op.startsWith("tx:") || op === "quota");
    expect(txOps).toEqual([
      "tx:lock",
      "tx:select",
      "tx:select",
      "quota",
      "tx:update",
      "tx:select",
      "tx:insert",
    ]);
    // Outside the transaction: the two read lookups before the lock, plus the
    // non-fatal onboarding completion stamp after commit; no seat count.
    expect(ops.filter((op) => op.startsWith("db:"))).toEqual([
      "db:select",
      "db:select",
      "db:execute",
    ]);
    // 4 members + 1 other pending invite (inv-1 itself excluded).
    expect(assertHouseholdQuota).toHaveBeenCalledWith(
      "owner",
      "hh-1",
      "max_household_members",
      5,
      1,
    );
  });
});

describe("acceptHouseholdInvite is conditional on acceptedAt IS NULL", () => {
  it("rejects when the conditional claim affects 0 rows (already accepted)", async () => {
    vi.mocked(assertHouseholdQuota).mockResolvedValueOnce(undefined);
    results.push(
      // invite lookup
      [
        {
          id: "inv-1",
          email: "b@example.com",
          householdId: "hh-1",
          invitedBy: "owner",
          role: "member",
        },
      ],
      // existing membership lookup
      [],
      [{ count: 1 }], // tx: members
      [], // tx: pending invites
      // conditional claim (update ... where acceptedAt is null) → 0 rows
      [],
    );
    const err = await acceptHouseholdInvite({
      userId: "user-b",
      userEmail: "b@example.com",
      token: "tok",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HouseholdInviteError);
    expect((err as HouseholdInviteError).code).toBe("INVALID");
    expect(inserts).toHaveLength(0);
  });

  it("adds the member when the claim succeeds", async () => {
    vi.mocked(assertHouseholdQuota).mockResolvedValueOnce(undefined);
    results.push(
      [
        {
          id: "inv-1",
          email: "b@example.com",
          householdId: "hh-1",
          invitedBy: "owner",
          role: "member",
        },
      ],
      [],
      [{ count: 1 }],
      [],
      [{ id: "inv-1" }],
      [{ name: "Family" }],
    );
    await expect(
      acceptHouseholdInvite({
        userId: "user-b",
        userEmail: "b@example.com",
        token: "tok",
      }),
    ).resolves.toEqual({ householdId: "hh-1", householdName: "Family" });
    expect(inserts).toEqual([
      { householdId: "hh-1", userId: "user-b", role: "member" },
    ]);
  });

  it("succeeds idempotently without duplicating membership when already a member", async () => {
    results.push(
      [
        {
          id: "inv-1",
          email: "b@example.com",
          householdId: "hh-1",
          invitedBy: "owner",
          role: "member",
          acceptedAt: new Date(),
        },
      ],
      [{ role: "member" }], // existing membership found
      [{ name: "Family" }], // household name lookup
    );
    await expect(
      acceptHouseholdInvite({
        userId: "user-b",
        userEmail: "b@example.com",
        token: "tok",
      }),
    ).resolves.toEqual({ householdId: "hh-1", householdName: "Family" });
    expect(inserts).toHaveLength(0);
    expect(assertHouseholdQuota).not.toHaveBeenCalled();
  });

  it("succeeds idempotently when a concurrent tab wins the claim under the lock", async () => {
    vi.mocked(assertHouseholdQuota).mockResolvedValueOnce(undefined);
    results.push(
      [
        {
          id: "inv-1",
          email: "b@example.com",
          householdId: "hh-1",
          invitedBy: "owner",
          role: "member",
        },
      ],
      [], // pre-tx: not a member yet
      [{ count: 1 }], // tx: members
      [], // tx: pending invites
      [], // tx: conditional claim returns 0 rows (concurrent tab won)
      [{ role: "member" }], // tx: now a member
      [{ name: "Family" }], // tx: household name
    );
    await expect(
      acceptHouseholdInvite({
        userId: "user-b",
        userEmail: "b@example.com",
        token: "tok",
      }),
    ).resolves.toEqual({ householdId: "hh-1", householdName: "Family" });
    expect(inserts).toHaveLength(0);
  });

  it("returns INVALID (not EMAIL_MISMATCH) for a wrong-email caller on an expired or accepted invite", async () => {
    results.push([
      {
        id: "inv-expired",
        email: "b@example.com",
        householdId: "hh-1",
        invitedBy: "owner",
        role: "member",
        expiresAt: new Date(Date.now() - DAY),
      },
    ]);
    const expiredErr = await acceptHouseholdInvite({
      userId: "user-other",
      userEmail: "other@example.com",
      token: "tok",
    }).catch((e: unknown) => e);
    expect(expiredErr).toBeInstanceOf(HouseholdInviteError);
    expect((expiredErr as HouseholdInviteError).code).toBe("INVALID");

    results.push([
      {
        id: "inv-used",
        email: "b@example.com",
        householdId: "hh-1",
        invitedBy: "owner",
        role: "member",
        acceptedAt: new Date(),
      },
    ]);
    const usedErr = await acceptHouseholdInvite({
      userId: "user-other",
      userEmail: "other@example.com",
      token: "tok",
    }).catch((e: unknown) => e);
    expect(usedErr).toBeInstanceOf(HouseholdInviteError);
    expect((usedErr as HouseholdInviteError).code).toBe("INVALID");
  });
});

describe("invite duplicate / member checks run under the seat lock", () => {
  it("rejects a duplicate pending invite found after the lock", async () => {
    results.push(
      [], // tx: member by email
      [{ id: "inv-dup" }], // tx: pending invite for this email
    );
    const err = await createHouseholdInvite({
      actorUserId: "owner",
      householdId: "hh-1",
      email: "dup@example.com",
      role: "member",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HouseholdInviteError);
    expect((err as HouseholdInviteError).code).toBe("DUPLICATE");
    expect(ops).toEqual(["tx:lock", "tx:select", "tx:select"]);
    expect(inserts).toHaveLength(0);
  });
});

describe("invite role escalation", () => {
  it("an admin cannot invite another admin", async () => {
    vi.mocked(assertCanManageMembers).mockResolvedValueOnce("admin");
    const err = await createHouseholdInvite({
      actorUserId: "admin-1",
      householdId: "hh-1",
      email: "new@example.com",
      role: "admin",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HouseholdMemberError);
    expect((err as HouseholdMemberError).code).toBe("INVALID_ROLE");
    expect(ops).toHaveLength(0);
    expect(mapHouseholdServiceError(err).status).toBe(400);
  });

  it("accept never inserts a stored owner role", async () => {
    vi.mocked(assertHouseholdQuota).mockResolvedValueOnce(undefined);
    results.push(
      [
        {
          id: "inv-1",
          email: "b@example.com",
          householdId: "hh-1",
          invitedBy: "owner",
          role: "owner",
        },
      ],
      [],
      [{ count: 1 }],
      [],
      [{ id: "inv-1" }],
      [{ name: "Family" }],
    );
    await acceptHouseholdInvite({
      userId: "user-b",
      userEmail: "b@example.com",
      token: "tok",
    });
    expect(inserts).toEqual([
      { householdId: "hh-1", userId: "user-b", role: "member" },
    ]);
  });
});

describe("mapHouseholdServiceError", () => {
  it("maps seat quota to the shared entitlement status (429)", () => {
    const err = new EntitlementError("QUOTA_EXCEEDED", "Seats full", {
      quota: "max_household_members",
    });
    expect(mapHouseholdServiceError(err).status).toBe(429);
  });
});
