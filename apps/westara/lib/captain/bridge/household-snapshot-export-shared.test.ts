import { describe, expect, it } from "vitest";

import {
  formatSnapshotMomChip,
  formatSnapshotPeriodLabel,
  shouldSnapshotUseDetailPage,
} from "@/lib/captain/bridge/household-snapshot-briefing-shared";
import {
  formatSnapshotAsOf,
  formatSnapshotDate,
  formatSnapshotEur,
  formatSnapshotPct,
  formatSnapshotPctUnsigned,
  type HouseholdSnapshotExportInput,
  hasHouseholdSnapshotSignal,
  householdSnapshotFilename,
  householdSnapshotPdfLabelsFromCopy,
  pdfSafeText,
  resolveSnapshotLayout,
} from "@/lib/captain/bridge/household-snapshot-export-shared";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";

const labels = householdSnapshotPdfLabelsFromCopy(EN_FAMILY_WEALTH_COPY_EXPORT);

function baseInput(
  overrides: Partial<HouseholdSnapshotExportInput> = {},
): HouseholdSnapshotExportInput {
  return {
    locale: "en",
    focus: "unified",
    hasPortfolio: true,
    hasHousehold: true,
    year: 2026,
    month: 3,
    monthLabel: "March 2026",
    totalAum: 250_000,
    dayChange: 1_200,
    dayChangePct: 0.48,
    cashOnHand: 18_000,
    cashCurrencies: ["EUR"],
    cashAsOfDate: "2026-03-15",
    envelopeAvailable: 4_200,
    incomeActual: 6_500,
    incomePlanned: 6_000,
    expenseActual: 4_100,
    expensePlanned: 4_500,
    netActual: 2_400,
    topExpenseCategory: "Groceries",
    topExpenseActual: 890,
    monthOverMonthChip: "€210 better than last month",
    highlights: [
      { label: "Income", value: "€6,500" },
      { label: "Net", value: "€2,400" },
      { label: "Savings rate", value: "37%" },
    ],
    encouragementLine: "Your family's wealth is on track this month.",
    treasury: {
      cashValue: 18_000,
      btcValue: 40_000,
      equitiesValue: 192_000,
      cashPct: 7.2,
      btcPct: 16,
      equitiesPct: 76.8,
    },
    trend: {
      values: [240_000, 245_000, 250_000],
      trendPct: 4.17,
      trendDirection: "up",
    },
    ...overrides,
  };
}

describe("hasHouseholdSnapshotSignal", () => {
  it("is true when any core metric is present", () => {
    expect(
      hasHouseholdSnapshotSignal({
        totalAum: null,
        cashOnHand: null,
        incomeActual: 100,
        expenseActual: null,
        netActual: null,
        envelopeAvailable: null,
      }),
    ).toBe(true);
    expect(
      hasHouseholdSnapshotSignal({
        totalAum: null,
        cashOnHand: null,
        incomeActual: null,
        expenseActual: null,
        netActual: null,
        envelopeAvailable: 50,
      }),
    ).toBe(true);
    expect(
      hasHouseholdSnapshotSignal({
        totalAum: null,
        cashOnHand: null,
        incomeActual: null,
        expenseActual: null,
        netActual: null,
        envelopeAvailable: null,
      }),
    ).toBe(false);
  });
});

describe("resolveSnapshotLayout", () => {
  it("shows full layout for unified captains with both domains", () => {
    const layout = resolveSnapshotLayout(baseInput());
    expect(layout.mode).toBe("full");
    expect(layout.showWealth).toBe(true);
    expect(layout.showHouseholdMonth).toBe(true);
    expect(layout.showTreasury).toBe(true);
    expect(layout.showTrend).toBe(true);
    expect(layout.heroKind).toBe("family_wealth");
  });

  it("hides investment sections for household focus", () => {
    const layout = resolveSnapshotLayout(
      baseInput({ focus: "household", hasPortfolio: true }),
    );
    expect(layout.showWealth).toBe(false);
    expect(layout.showTreasury).toBe(false);
    expect(layout.mode).toBe("household");
    expect(layout.heroKind).toBe("ready_to_assign");
  });

  it("hides month for portfolio focus without household data", () => {
    const layout = resolveSnapshotLayout(
      baseInput({
        focus: "portfolio",
        hasHousehold: false,
        incomeActual: null,
        expenseActual: null,
        netActual: null,
        envelopeAvailable: null,
      }),
    );
    expect(layout.showHouseholdMonth).toBe(false);
    expect(layout.mode).toBe("portfolio");
    expect(layout.heroKind).toBe("family_wealth");
  });
});

describe("pdfSafeText", () => {
  it("keeps formatter NBSP and uses a plain minus", () => {
    expect(pdfSafeText("€1\u00A0200\u221245")).toBe("€1\u00A0200-45");
  });

  it("drops word-joiners so signs stay glued", () => {
    expect(pdfSafeText("-\u20600,63 %")).toBe("-0,63 %");
  });
});

describe("formatSnapshotEur / formatSnapshotPct", () => {
  it("formats finite values and em dash for null", () => {
    expect(formatSnapshotEur(null, "en")).toBe("—");
    expect(formatSnapshotEur(1200, "en")).toMatch(/1/);
    expect(formatSnapshotPct(1.5, "en")).toMatch(/\+/);
    expect(formatSnapshotPctUnsigned(7.2, "en")).not.toMatch(/^\+/);
    expect(formatSnapshotPct(null, "de")).toBe("—");
  });
});

describe("formatSnapshotAsOf", () => {
  it("builds the as-of hint", () => {
    expect(formatSnapshotAsOf("2026-03-15", "en", labels)).toMatch(/as of/i);
    expect(formatSnapshotAsOf(null, "en", labels)).toBeNull();
  });
});

describe("formatSnapshotPeriodLabel", () => {
  it("uses long month and year", () => {
    expect(formatSnapshotPeriodLabel(2026, 9, "en")).toMatch(/September 2026/);
    expect(formatSnapshotPeriodLabel(2026, 9, "de")).toMatch(/September 2026/);
  });
});

describe("formatSnapshotDate", () => {
  it("uses the UI format locale, not English for every locale", () => {
    expect(formatSnapshotDate("2026-03-15", "fr")).toMatch(/mars/i);
  });
});

describe("formatSnapshotMomChip", () => {
  it("uses the amount template with a space after money", () => {
    const chip = formatSnapshotMomChip(
      {
        locale: "de",
        monthOverMonthAmount: 6527.57,
        monthOverMonthChip: "6.527,57 €besser als im letzten Monat",
        baseCurrency: "EUR",
      },
      labels,
    );
    expect(chip).toMatch(/better than last month/);
    expect(chip).not.toMatch(/€better/);
  });
});

describe("shouldSnapshotUseDetailPage", () => {
  it("paginates when wealth and household both have signal", () => {
    const input = baseInput();
    expect(
      shouldSnapshotUseDetailPage(input, resolveSnapshotLayout(input)),
    ).toBe(true);
  });

  it("stays on one page for a thin household-only snapshot", () => {
    const input = baseInput({
      focus: "household",
      hasPortfolio: false,
      totalAum: null,
      treasury: null,
      trend: null,
      allocationHoldings: [],
      recentActivity: [],
      topSpendCategories: [],
      cashflowYtd: null,
    });
    expect(
      shouldSnapshotUseDetailPage(input, resolveSnapshotLayout(input)),
    ).toBe(false);
  });
});

describe("householdSnapshotFilename", () => {
  it("uses period and slug", () => {
    expect(
      householdSnapshotFilename(
        { year: 2026, month: 3, generatedAt: new Date("2026-03-20") },
        labels,
      ),
    ).toBe("family-snapshot-2026-03.pdf");
  });
});

describe("householdSnapshotPdfLabelsFromCopy", () => {
  it("maps English family wealth copy", () => {
    expect(labels.documentTitle).toBe("Family snapshot");
    expect(labels.filenameSlug).toBe("family-snapshot");
    expect(labels.footer).toContain("westara.io");
  });
});
