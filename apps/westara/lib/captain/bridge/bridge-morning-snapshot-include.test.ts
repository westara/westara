import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";

/**
 * Each Übersicht dashboard reads only what it shows (2026-12-22): the
 * settlement hint and the broker cash move live on the Vermögen hero, the
 * CFO pack (and the savings accounts it needs) on Haushalt.
 */
const reads = vi.hoisted(() => ({
  pendingSettlement: vi.fn(),
  cashSnapshotMove: vi.fn(),
  savingsAccounts: vi.fn(),
  cfoPack: vi.fn(),
}));

vi.mock("@/lib/captain/bridge/pending-settlement", () => ({
  getPendingSettlementSnapshot: reads.pendingSettlement,
}));
vi.mock("@/lib/captain/bridge/cash-snapshot-move", () => ({
  getCashSnapshotMove: reads.cashSnapshotMove,
}));
vi.mock("@/lib/captain/budget/savings-accounts", () => ({
  listSavingsAccountRefs: reads.savingsAccounts,
}));
vi.mock("@/lib/captain/ai/cfo-pack", () => ({
  buildCfoPackFromBudgetSnapshot: reads.cfoPack,
}));

// Everything both dashboards read: plain stand-ins.
vi.mock("@/lib/captain/bridge", () => ({
  getBridgePageData: () =>
    Promise.resolve({
      hasFleetData: false,
      totalWealth: 0,
      illiquidNet: 0,
      positionCount: 0,
      treasury: { cashValue: 0 },
    }),
}));
vi.mock("@/lib/captain/budget", () => ({
  getBudgetRows: () => Promise.resolve([]),
}));
vi.mock("@/lib/household/overview", () => ({
  getHouseholdOverview: () => Promise.resolve(null),
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getCaptainFocus: () => Promise.resolve("unified"),
}));
vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: () => Promise.resolve("de"),
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForUser: () => Promise.resolve(null),
}));
vi.mock("@/lib/captain/profile", () => ({
  getCaptainProfile: () =>
    Promise.resolve({ timezone: "Europe/Berlin", displayName: "Ada" }),
}));
vi.mock("@/lib/captain/profile/ensure-captain-profile", () => ({
  ensureCaptainProfileForRead: () => Promise.resolve(),
}));
vi.mock("@/lib/captain/core/family-wealth-onboarding", () => ({
  getFamilyWealthOnboardingSnapshot: () => Promise.resolve({}),
}));
vi.mock("@/lib/captain/budget/budget-transactions", () => ({
  getBudgetTransactions: () => Promise.resolve([]),
}));
vi.mock("@/lib/captain/fleet", () => ({
  getFleetAccountsForLedger: () => Promise.resolve([]),
}));
vi.mock("@/lib/captain/reports/logbook", () => ({
  getLogbookAccountCounts: () => Promise.resolve({}),
  getLogbookRowsPaginated: () => Promise.resolve({ rows: [] }),
}));
vi.mock("@/lib/captain/bridge/family-wealth", () => ({
  loadBridgeAumTape: () => Promise.resolve(null),
  bridgeNetWorthTrendFromTape: () => null,
}));
vi.mock("@/lib/captain/contracts/contracts", () => ({
  getContractsCommittedMonthly: () => Promise.resolve(null),
}));
vi.mock("@/lib/captain/bridge/bridge-household-cash", () => ({
  buildBridgeHouseholdCashSnapshot: () => ({
    hasHousehold: false,
    cashOnHand: 0,
    availableCash: 0,
  }),
}));
vi.mock("@/lib/captain/bridge/bridge-monthly-recap", () => ({
  getBridgeMonthlyRecapSnapshot: () => Promise.resolve({}),
}));
vi.mock("@/lib/household/members", () => ({
  listHouseholdMembers: () => Promise.resolve([]),
}));

import { loadBridgeMorningSnapshot } from "@/lib/captain/bridge/bridge-morning-snapshot";
import { EMPTY_PENDING_SETTLEMENT_SNAPSHOT } from "@/lib/captain/bridge/pending-settlement-shared";

const settlement = { ...EMPTY_PENDING_SETTLEMENT_SNAPSHOT, tradeCount: 2 };
const cashMove = { accountName: "Giro", deltaEur: 40, reservedEur: null };
const cfoPack = { runwayMonths: 4 };

function load(include?: Parameters<typeof loadBridgeMorningSnapshot>[3]) {
  return loadBridgeMorningSnapshot(
    "user-1",
    { kind: "all" },
    {} as FamilyWealthCopy,
    include,
  );
}

beforeEach(() => {
  for (const read of Object.values(reads)) read.mockReset();
  reads.pendingSettlement.mockResolvedValue(settlement);
  reads.cashSnapshotMove.mockResolvedValue(cashMove);
  reads.savingsAccounts.mockResolvedValue([]);
  reads.cfoPack.mockReturnValue(cfoPack);
});

describe("loadBridgeMorningSnapshot include flags", () => {
  it("Vermögen (settlement): the hero's reads, no CFO pack", async () => {
    const morning = await load({ settlement: true });
    expect(reads.pendingSettlement).toHaveBeenCalledWith("user-1", {
      kind: "all",
    });
    expect(reads.cashSnapshotMove).toHaveBeenCalledTimes(1);
    expect(morning.pendingSettlement).toBe(settlement);
    expect(morning.cashSnapshotMove).toBe(cashMove);
    expect(reads.savingsAccounts).not.toHaveBeenCalled();
    expect(reads.cfoPack).not.toHaveBeenCalled();
    expect(morning.cfoPack).toBeNull();
  });

  it("Haushalt (cfoPack): savings accounts and the pack, no settlement reads", async () => {
    const morning = await load({ cfoPack: true });
    expect(reads.savingsAccounts).toHaveBeenCalledTimes(1);
    expect(reads.cfoPack).toHaveBeenCalledTimes(1);
    expect(morning.cfoPack).toBe(cfoPack);
    expect(reads.pendingSettlement).not.toHaveBeenCalled();
    expect(reads.cashSnapshotMove).not.toHaveBeenCalled();
    // Empty, not missing: callers keep reading the same shape.
    expect(morning.pendingSettlement).toEqual(
      EMPTY_PENDING_SETTLEMENT_SNAPSHOT,
    );
    expect(morning.cashSnapshotMove).toBeNull();
  });

  it("asks for nothing extra when no dashboard names it", async () => {
    const morning = await load();
    for (const read of Object.values(reads)) {
      expect(read).not.toHaveBeenCalled();
    }
    expect(morning.cfoPack).toBeNull();
    expect(morning.cashSnapshotMove).toBeNull();
  });

  it("both flags: everything, as one page would need", async () => {
    await load({ settlement: true, cfoPack: true });
    for (const read of Object.values(reads)) {
      expect(read).toHaveBeenCalledTimes(1);
    }
  });

  it("a failed CFO pack leaves the runway out, not the page", async () => {
    reads.cfoPack.mockImplementation(() => {
      throw new Error("bad rows");
    });
    const morning = await load({ cfoPack: true });
    expect(morning.cfoPack).toBeNull();
  });
});
