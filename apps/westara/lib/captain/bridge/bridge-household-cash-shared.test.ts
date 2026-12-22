import { describe, expect, it } from "vitest";

import type { BridgeHouseholdCashSnapshot } from "@/lib/captain/bridge/bridge-household-cash-shared";

describe("bridge-household-cash-shared", () => {
  it("exports a cash snapshot type usable on Bridge", () => {
    const sample: BridgeHouseholdCashSnapshot = {
      year: 2026,
      month: 8,
      availableCash: 0,
      cashOnHand: 0,
      hasInvestments: false,
      hasHousehold: true,
      hasPortfolio: false,
      cashSharePct: 0,
      investSharePct: 0,
      cashAccountId: null,
      cashAccountTransactionCount: 0,
    };
    expect(sample.hasHousehold).toBe(true);
  });
});
