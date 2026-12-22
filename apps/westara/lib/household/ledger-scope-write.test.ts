import { beforeEach, describe, expect, it, vi } from "vitest";

const { serviceRows } = vi.hoisted(() => ({ serviceRows: [] as string[] }));

vi.mock("@/lib/db", () => ({
  withUserDb: vi.fn(
    async (userId: string, fn: (db: { kind: string }) => Promise<unknown>) =>
      fn({ kind: `user:${userId}` }),
  ),
  withServiceDb: vi.fn(async (fn: (db: { kind: string }) => Promise<unknown>) =>
    fn({ kind: "service" }),
  ),
  withServiceDbTransaction: vi.fn(
    async (fn: (db: { kind: string }) => Promise<unknown>) => {
      const snapshot = [...serviceRows];
      try {
        return await fn({ kind: "service-tx" });
      } catch (error) {
        serviceRows.length = 0;
        serviceRows.push(...snapshot);
        throw error;
      }
    },
  ),
}));

import { withServiceDb, withServiceDbTransaction, withUserDb } from "@/lib/db";
import {
  type HouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";

function ownMeScope(): HouseholdLedgerScope {
  return {
    actorUserId: "actor",
    householdId: "hh-1",
    role: "owner",
    isReadOnly: false,
    isInvitedMember: false,
    memberUserIds: ["actor", "member"],
    filter: { kind: "me" },
    filterUserIds: ["actor"],
    writeUserId: "actor",
  };
}

function otherPersonScope(): HouseholdLedgerScope {
  return {
    actorUserId: "actor",
    householdId: "hh-1",
    role: "owner",
    isReadOnly: false,
    isInvitedMember: false,
    memberUserIds: ["actor", "member"],
    filter: { kind: "person", userId: "member" },
    filterUserIds: ["member"],
    writeUserId: "member",
  };
}

describe("withHouseholdLedgerWrite", () => {
  beforeEach(() => {
    serviceRows.length = 0;
    vi.mocked(withUserDb).mockClear();
    vi.mocked(withServiceDb).mockClear();
    vi.mocked(withServiceDbTransaction).mockClear();
  });

  it("uses withUserDb for own Me writes", async () => {
    const seen = await withHouseholdLedgerWrite(ownMeScope(), async (db) => db);
    expect(seen).toEqual({ kind: "user:actor" });
    expect(withUserDb).toHaveBeenCalledTimes(1);
    expect(withServiceDbTransaction).not.toHaveBeenCalled();
    expect(withServiceDb).not.toHaveBeenCalled();
  });

  it("uses a service transaction for other-person writes", async () => {
    const seen = await withHouseholdLedgerWrite(
      otherPersonScope(),
      async (db) => db,
    );
    expect(seen).toEqual({ kind: "service-tx" });
    expect(withServiceDbTransaction).toHaveBeenCalledTimes(1);
    expect(withUserDb).not.toHaveBeenCalled();
    expect(withServiceDb).not.toHaveBeenCalled();
  });

  it("rolls back staged rows when the write callback throws", async () => {
    await expect(
      withHouseholdLedgerWrite(otherPersonScope(), async () => {
        serviceRows.push("transaction");
        serviceRows.push("holding-rebuild");
        throw new Error("rebuild failed");
      }),
    ).rejects.toThrow("rebuild failed");
    expect(serviceRows).toEqual([]);
    expect(withServiceDbTransaction).toHaveBeenCalledTimes(1);
  });

  it("keeps staged rows when the write callback commits", async () => {
    await withHouseholdLedgerWrite(otherPersonScope(), async () => {
      serviceRows.push("transaction");
    });
    expect(serviceRows).toEqual(["transaction"]);
  });
});

describe("withHouseholdLedgerDb reads", () => {
  beforeEach(() => {
    vi.mocked(withUserDb).mockClear();
    vi.mocked(withServiceDb).mockClear();
    vi.mocked(withServiceDbTransaction).mockClear();
  });

  it("keeps All / other-person reads on withServiceDb without a TX", async () => {
    const seen = await withHouseholdLedgerDb(
      otherPersonScope(),
      async (db) => db,
    );
    expect(seen).toEqual({ kind: "service" });
    expect(withServiceDb).toHaveBeenCalledTimes(1);
    expect(withServiceDbTransaction).not.toHaveBeenCalled();
  });
});
