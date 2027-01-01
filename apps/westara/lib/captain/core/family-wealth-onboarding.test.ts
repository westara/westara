import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import type { HouseholdOverview } from "@/lib/household/household-shared";

const mocks = vi.hoisted(() => ({
  getHouseholdOverview: vi.fn(),
  getCaptainDisplayIdentity: vi.fn(),
}));

/** Every query chain resolves to no rows: a captain with nothing set up yet. */
function emptyRowsDb(): unknown {
  const chain: unknown = new Proxy(() => chain, {
    get: (_target, prop) =>
      prop === "then"
        ? (resolve: (rows: unknown[]) => void) => resolve([])
        : () => chain,
    apply: () => chain,
  });
  return chain;
}

vi.mock("@/lib/db", () => ({
  withUserDb: async (_userId: string, fn: (db: unknown) => unknown) =>
    fn(emptyRowsDb()),
}));
vi.mock("@/lib/household/overview", () => ({
  getHouseholdOverview: mocks.getHouseholdOverview,
}));
vi.mock("@/lib/captain/profile", () => ({
  getCaptainProfile: async () => ({ timezone: "Europe/Berlin" }),
  getCaptainDisplayIdentity: mocks.getCaptainDisplayIdentity,
}));
vi.mock("@/lib/captain/accounts", () => ({
  getAccountsSettings: async () => [],
}));
vi.mock("@/lib/captain/budget", () => ({
  getBudgetRows: async () => [],
}));
vi.mock("@/lib/captain/budget/budget-transactions-rollup", () => ({
  monthBucketClause: () => undefined,
}));
vi.mock("@/lib/captain/fleet/fleet-state", () => ({
  hasFleetData: async () => false,
}));

import {
  getFamilyWealthOnboardingSnapshot,
  getFamilyWealthSetupSnapshot,
  realBudgetBookingClause,
} from "@/lib/captain/core/family-wealth-onboarding";

function overview(fields: Partial<HouseholdOverview>): HouseholdOverview {
  return {
    id: "hh-1",
    name: "Harbour",
    ownerId: "user-1",
    ownerName: "Owner",
    createdAt: "2026-01-01T00:00:00.000Z",
    memberCount: 1,
    pendingInviteCount: 0,
    actorRole: "owner",
    entitlements: {} as EntitlementSnapshot,
    canManageMembers: true,
    canInvite: true,
    memberQuota: 5,
    isSovereign: false,
    ...fields,
  };
}

describe("family-wealth onboarding: one household overview per load", () => {
  beforeEach(() => {
    mocks.getHouseholdOverview.mockReset();
    mocks.getCaptainDisplayIdentity.mockReset();
    mocks.getCaptainDisplayIdentity.mockResolvedValue({
      email: "captain@example.test",
    });
  });

  it("uses the page's overview for the family step and the name", async () => {
    const snapshot = await getFamilyWealthOnboardingSnapshot("user-1", {
      householdOverview: overview({ memberCount: 2, name: " Harbour " }),
      hasPortfolio: false,
      cashOnHand: 0,
      budgetRows: [],
    });

    expect(mocks.getHouseholdOverview).not.toHaveBeenCalled();
    expect(snapshot.hasFamilyMember).toBe(true);
    expect(snapshot.householdName).toBe("Harbour");
  });

  it("takes a passed `null` as no household without reading again", async () => {
    const snapshot = await getFamilyWealthOnboardingSnapshot("user-1", {
      householdOverview: null,
    });

    expect(mocks.getHouseholdOverview).not.toHaveBeenCalled();
    expect(snapshot.hasFamilyMember).toBe(false);
    expect(snapshot.householdName).toBeNull();
  });

  it("reads the overview once when the caller has none", async () => {
    mocks.getHouseholdOverview.mockResolvedValue(
      overview({ pendingInviteCount: 1 }),
    );

    const page = await getFamilyWealthOnboardingSnapshot("user-1");
    const setup = await getFamilyWealthSetupSnapshot("user-1");

    expect(mocks.getHouseholdOverview).toHaveBeenCalledTimes(2);
    expect(mocks.getHouseholdOverview).toHaveBeenNthCalledWith(1, "user-1");
    expect(mocks.getHouseholdOverview).toHaveBeenNthCalledWith(2, "user-1");
    for (const snapshot of [page, setup]) {
      expect(snapshot.hasFamilyMember).toBe(true);
      expect(snapshot.householdName).toBe("Harbour");
    }
  });

  it("counts a failed overview read as no household, as before", async () => {
    mocks.getHouseholdOverview.mockRejectedValue(new Error("read failed"));

    const snapshot = await getFamilyWealthSetupSnapshot("user-1");

    expect(mocks.getHouseholdOverview).toHaveBeenCalledTimes(1);
    expect(snapshot.hasFamilyMember).toBe(false);
    expect(snapshot.householdName).toBeNull();
    expect(snapshot.suggestedHouseholdName).not.toBe("");
  });
});

describe("the booking that ticks Buchungen holen", () => {
  const { sql, params } = new PgDialect().sqlToQuery(realBudgetBookingClause());

  it("counts a booking entered by hand, which has no import marker", () => {
    expect(sql).toContain("coalesce(");
    expect(sql).not.toMatch(/is not null|length\(/);
  });

  it("leaves out rows the app wrote itself and split legs", () => {
    expect(params).toEqual([
      "demo:%",
      "legacy-bucket:%",
      "reconcile:drop:%",
      "starter:%",
    ]);
    expect(sql).toContain("is distinct from 'leg'");
  });
});
