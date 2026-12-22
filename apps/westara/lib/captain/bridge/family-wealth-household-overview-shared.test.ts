import { describe, expect, it } from "vitest";

import {
  buildFamilyWealthHouseholdOverviewSnapshot,
  shouldShowFamilyWealthHouseholdOverview,
} from "@/lib/captain/bridge/family-wealth-household-overview-shared";

describe("family-wealth-household-overview-shared", () => {
  it("shows overview for household-only captains", () => {
    expect(
      shouldShowFamilyWealthHouseholdOverview({
        hasHousehold: true,
        hasPortfolio: false,
      }),
    ).toBe(true);
    expect(
      shouldShowFamilyWealthHouseholdOverview({
        hasHousehold: true,
        hasPortfolio: true,
      }),
    ).toBe(false);
    expect(
      shouldShowFamilyWealthHouseholdOverview({
        hasHousehold: false,
        hasPortfolio: false,
      }),
    ).toBe(false);
  });

  it("builds snapshot from recap and treasury context", () => {
    const snapshot = buildFamilyWealthHouseholdOverviewSnapshot({
      recap: {
        periodKey: "2026-07",
        year: 2026,
        month: 7,
        monthLabel: "July",
        timeZone: "Europe/Berlin",
        hasHousehold: true,
        hasPortfolio: false,
        incomePlanned: null,
        incomeActual: 5200,
        expensePlanned: null,
        expenseActual: 3100,
        netActual: 2100,
        previousPeriod: null,
        priorSameDayNet: null,
        topExpenseCategory: null,
        topExpenseActual: null,
        topSpendCategories: [],
        spendGravity: [],
        spendGravityWindows: { sixMonth: [], year: [] },
        totalAum: null,
        dayChangePct: null,
        trendPct: null,
        trendDirection: null,
        highlights: [
          { id: "income", label: "Income", value: "€5,200" },
          { id: "spent", label: "Spent", value: "€3,100" },
        ],
        encouragementLine: "Steady month so far.",
        monthOverMonthChip: null,
        monthOverMonthAmount: null,
        cashflowTrend: [],
        cashflowDaily: { current: null, previous: null },
        cashflowYtd: null,
        dayDriverSymbols: null,
      },
      cashOnHand: 8000,
      envelopeAvailable: 1200,
      hasCashLinked: true,
    });

    expect(snapshot.monthLabel).toBe("July");
    expect(snapshot.highlights).toHaveLength(2);
    expect(snapshot.hasCashLinked).toBe(true);
    expect(snapshot.encouragementLine).toMatch(/steady/i);
  });
});
