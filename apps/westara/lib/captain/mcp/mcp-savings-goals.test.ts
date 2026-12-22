import { beforeEach, describe, expect, it, vi } from "vitest";

import { mcpListSavingsGoals } from "@/lib/captain/mcp/mcp-savings-goals";

type StoredGoal = {
  id: string;
  userId: string;
  name: string;
  targetAmount: string;
  currency: string;
  targetDate: string | null;
};

type StoredLink = {
  goalId: string;
  accountId: string;
  householdId: string | null;
};

const { goalRows, linkRows } = vi.hoisted(() => {
  const goalRows: StoredGoal[] = [];
  const linkRows: StoredLink[] = [];
  return { goalRows, linkRows };
});

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => ({
    actorUserId: "user-1",
    filterUserIds: ["user-1"],
    householdId: "hh-1",
    role: "owner",
    filter: { kind: "all" },
  })),
  withHouseholdLedgerDb: async (
    _scope: unknown,
    fn: (db: {
      select: () => {
        from: () => {
          where: () => {
            orderBy: () => Promise<StoredGoal[]>;
          };
          innerJoin: () => {
            where: () => Promise<StoredLink[]>;
          };
        };
      };
    }) => Promise<unknown>,
  ) =>
    fn({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => Promise.resolve(goalRows),
          }),
          innerJoin: () => ({
            where: () => Promise.resolve(linkRows),
          }),
        }),
      }),
    }),
}));

vi.mock("@/lib/captain/profile", () => ({
  getCaptainProfile: vi.fn(async () => ({
    baseCurrency: "EUR",
    timezone: "UTC",
  })),
}));

vi.mock("@/lib/captain/accounts/accounts-settings-query", () => ({
  getAccountsSettings: vi.fn(async () => [
    {
      id: "pot-1",
      userId: "user-1",
      attribution: "mine",
      totalValue: 500,
    },
    {
      id: "pot-2",
      userId: "user-1",
      attribution: "mine",
      totalValue: 800,
    },
  ]),
}));

vi.mock("@/lib/entitlements/access", () => ({
  getUserEntitlements: vi.fn(async () => ({
    planId: "saas_free",
    billingMode: "none",
  })),
}));

describe("list_savings_goals plan cap", () => {
  beforeEach(() => {
    goalRows.length = 0;
    linkRows.length = 0;
  });

  it("returns one goal for a Free plan when more than one exists", async () => {
    goalRows.push(
      {
        id: "goal-1",
        userId: "user-1",
        name: "Holiday",
        targetAmount: "6000.00",
        currency: "EUR",
        targetDate: "2026-11-02",
      },
      {
        id: "goal-2",
        userId: "user-1",
        name: "Car",
        targetAmount: "4000.00",
        currency: "EUR",
        targetDate: null,
      },
    );
    linkRows.push(
      { goalId: "goal-1", accountId: "pot-1", householdId: "hh-1" },
      { goalId: "goal-2", accountId: "pot-2", householdId: "hh-1" },
    );

    const page = await mcpListSavingsGoals({
      userId: "user-1",
      includeArt9: false,
    });

    expect(page.goals).toHaveLength(1);
    expect(page.goals[0]?.id).toBe("goal-1");
    expect(page.total).toBe(2);
    expect(page.truncated).toBe(true);
  });
});
