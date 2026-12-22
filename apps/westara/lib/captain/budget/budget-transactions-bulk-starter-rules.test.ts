import { beforeEach, describe, expect, it, vi } from "vitest";

const ensureStarter = vi.hoisted(() => vi.fn());

vi.mock("@/lib/captain/budget/budget-rules-starter", () => ({
  ensureStarterBudgetRules: ensureStarter,
}));
vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => ({ actorUserId: "actor-1" })),
  assertLedgerWriteUserId: vi.fn(() => "user-1"),
  withHouseholdLedgerWrite: vi.fn(async () => ({
    created: [],
    skipped: 0,
    replaced: 0,
    refreshed: 0,
    linked: 0,
    failed: 0,
    balanceParity: null,
    statement: null,
  })),
}));
vi.mock("@/lib/captain/budget/budget-custom-categories", () => ({
  getBudgetCustomCategories: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/audit/domain-mutation-audit", () => ({
  recordStaffDomainMutation: vi.fn(async () => {}),
}));
vi.mock("@/lib/onboarding/activation-analytics", () => ({
  recordRealDataActivation: vi.fn(async () => {}),
}));
vi.mock("@/lib/db", () => ({}));

import { createBudgetTransactionsBulk } from "@/lib/captain/budget/budget-transactions-bulk";

describe("statement import (bulk create) starter rules", () => {
  beforeEach(() => ensureStarter.mockReset());

  it("seeds starter rules for bank_ingest and reports how many were created", async () => {
    ensureStarter.mockResolvedValue({ created: 7 });
    const out = await createBudgetTransactionsBulk(
      "actor-1",
      { transactions: [] } as never,
      { kind: "all" },
    );
    expect(ensureStarter).toHaveBeenCalledWith(
      "actor-1",
      { kind: "all" },
      "bank_ingest",
    );
    expect(out.starterRulesCreated).toBe(7);
  });
});
