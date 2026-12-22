import { describe, expect, it } from "vitest";

import {
  buildBriefingKpiStrip,
  formatSnapshotMomChip,
  formatSnapshotOfPlan,
  formatSnapshotPeriodLabel,
  shouldSnapshotUseDetailPage,
} from "@/lib/captain/bridge/household-snapshot-briefing-shared";
import {
  buildAllocationBarSlices,
  buildSnapshotKpiStrip,
  filterSnapshotHighlights,
  formatPlanHint,
  formatSnapshotAsOf,
  formatSnapshotDate,
  formatSnapshotEur,
  formatSnapshotPct,
  formatSnapshotPctUnsigned,
  formatSnapshotTrendLabel,
  type HouseholdSnapshotExportInput,
  hasHouseholdSnapshotSignal,
  householdSnapshotFilename,
  householdSnapshotPdfLabelsFromCopy,
  normalizeSnapshotLabel,
  pdfSafeText,
  resolveHeroMetric,
  resolveSnapshotBodyColumns,
  resolveSnapshotLayout,
  snapshotStructuredLabels,
  sparklineNormalizedPoints,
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

describe("resolveSnapshotBodyColumns", () => {
  it("marks dual columns for full picture", () => {
    const input = baseInput();
    const layout = resolveSnapshotLayout(input);
    const body = resolveSnapshotBodyColumns(input, layout);
    expect(body.dualColumns).toBe(true);
    expect(body.showWealthCol).toBe(true);
    expect(body.showMonthCol).toBe(true);
  });
});

describe("pdfSafeText", () => {
  it("strips formatter NBSP and unicode minus", () => {
    expect(pdfSafeText("€1\u00A0200\u221245")).toBe("€1 200-45");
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

describe("formatSnapshotTrendLabel", () => {
  it("localizes direction templates", () => {
    expect(formatSnapshotTrendLabel(4.2, "up", "en", labels)).toContain(
      "Growing",
    );
    expect(formatSnapshotTrendLabel(-2, "down", "en", labels)).toContain(
      "Down",
    );
    expect(formatSnapshotTrendLabel(null, "flat", "en", labels)).toContain(
      "snapshots",
    );
  });
});

describe("formatPlanHint / formatSnapshotAsOf", () => {
  it("builds plan and as-of hints", () => {
    expect(formatPlanHint(4500, "en", labels)).toMatch(/plan/i);
    expect(formatPlanHint(null, "en", labels)).toBeNull();
    expect(formatPlanHint(0, "en", labels)).toBeNull();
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

describe("formatSnapshotOfPlan", () => {
  it("prints the real spend ratio instead of capping at 200%", () => {
    const label = formatSnapshotOfPlan(9_000, 3_000, "en", labels);
    expect(label).toMatch(/300/);
    expect(label).not.toMatch(/200/);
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

describe("buildBriefingKpiStrip", () => {
  it("surfaces unrealized and realized on the wealth brief", () => {
    const input = baseInput({
      openPnl: 12_000,
      openPnlPct: 3.2,
      realizedYtdPnl: -800,
      realizedYtdPct: -0.2,
      positionCount: 14,
    });
    const layout = resolveSnapshotLayout(input);
    const strip = buildBriefingKpiStrip(input, layout, labels);
    expect(strip.some((item) => item.label === labels.unrealized)).toBe(true);
    expect(strip.some((item) => item.label === labels.realizedYtd)).toBe(true);
    expect(strip.some((item) => item.label === labels.positions)).toBe(true);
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

describe("buildAllocationBarSlices", () => {
  it("drops zero slices and keeps colors", () => {
    const slices = buildAllocationBarSlices(
      {
        cashValue: 10_000,
        btcValue: 0,
        equitiesValue: 90_000,
        cashPct: 10,
        btcPct: 0,
        equitiesPct: 90,
      },
      labels,
    );
    expect(slices.map((s) => s.key)).toEqual(["cash", "equities"]);
    expect(slices[0]?.color).toHaveLength(3);
  });
});

describe("sparklineNormalizedPoints", () => {
  it("normalizes two or more positive points", () => {
    const pts = sparklineNormalizedPoints([100, 150, 200]);
    expect(pts).toHaveLength(3);
    expect(pts[0]?.x).toBe(0);
    expect(pts[2]?.x).toBe(1);
    expect(pts[0]?.y).toBeGreaterThan(pts[2]?.y ?? 0);
  });

  it("returns empty for sparse data", () => {
    expect(sparklineNormalizedPoints([100])).toEqual([]);
  });
});

describe("filterSnapshotHighlights", () => {
  it("caps, drops empty, and excludes structured labels", () => {
    const filtered = filterSnapshotHighlights(
      [
        { label: "Income", value: "€1" },
        { label: "", value: "2" },
        { label: "Savings rate", value: "37%" },
        { label: "Net", value: "€2" },
        { label: "Custom", value: "x" },
      ],
      {
        max: 3,
        excludeLabels: snapshotStructuredLabels(labels, {
          cashCurrencies: ["EUR"],
          topExpenseCategory: null,
        }),
      },
    );
    expect(filtered.map((h) => h.label)).toEqual(["Savings rate", "Custom"]);
  });

  it("drops recap ids even when the translated label differs", () => {
    const filtered = filterSnapshotHighlights(
      [
        { id: "household-spend", label: "Ausgegeben", value: "€1" },
        { id: "household-net", label: "Netto", value: "€2" },
        { label: "Savings rate", value: "37%" },
      ],
      { max: 3 },
    );
    expect(filtered.map((h) => h.label)).toEqual(["Savings rate"]);
  });

  it("normalizes labels for de-dupe", () => {
    expect(normalizeSnapshotLabel("  Family  Wealth ")).toBe("family wealth");
  });
});

describe("resolveHeroMetric", () => {
  it("uses family wealth for full picture", () => {
    const layout = resolveSnapshotLayout(baseInput());
    const hero = resolveHeroMetric(baseInput(), layout, labels);
    expect(hero.label).toBe(labels.familyWealth);
    expect(hero.value).not.toBe("—");
    expect(hero.hint).toMatch(/Today/);
  });

  it("appends day-driver symbols to the wealth hint", () => {
    const input = baseInput({
      dayDriverSymbols: ["VWCE", "AAPL", "MSFT"],
    });
    const layout = resolveSnapshotLayout(input);
    const hero = resolveHeroMetric(input, layout, labels);
    expect(hero.hint).toMatch(/VWCE/);
    expect(hero.hint).toMatch(/AAPL/);
    expect(hero.hint).toMatch(/MSFT/);
  });

  it("omits a flat day-change hint", () => {
    const input = baseInput({ dayChange: 0, dayChangePct: 0 });
    const layout = resolveSnapshotLayout(input);
    const hero = resolveHeroMetric(input, layout, labels);
    expect(hero.hint).toBeNull();
  });

  it("uses ready to assign for household-only", () => {
    const input = baseInput({
      focus: "household",
      hasPortfolio: false,
      totalAum: null,
    });
    const layout = resolveSnapshotLayout(input);
    const hero = resolveHeroMetric(input, layout, labels);
    expect(hero.label).toBe(labels.readyToAssign);
  });
});

describe("householdSnapshotPdfLabelsFromCopy", () => {
  it("maps English family wealth copy", () => {
    expect(labels.documentTitle).toBe("Family snapshot");
    expect(labels.filenameSlug).toBe("family-snapshot");
    expect(labels.footer).toContain("westara.io");
  });
});

describe("buildSnapshotKpiStrip", () => {
  it("is empty when dual columns own the detail", () => {
    const input = baseInput();
    const layout = resolveSnapshotLayout(input);
    const body = resolveSnapshotBodyColumns(input, layout);
    expect(body.dualColumns).toBe(true);
    const strip = buildSnapshotKpiStrip(input, layout, labels, {
      dualColumns: true,
    });
    expect(strip).toEqual([]);
  });

  it("surfaces liquidity under portfolio-only hero", () => {
    const input = baseInput({
      focus: "portfolio",
      hasHousehold: false,
      incomeActual: null,
      expenseActual: null,
      netActual: null,
      envelopeAvailable: 1_000,
    });
    const layout = resolveSnapshotLayout(input);
    const body = resolveSnapshotBodyColumns(input, layout);
    const strip = buildSnapshotKpiStrip(input, layout, labels, {
      dualColumns: body.dualColumns,
    });
    expect(layout.mode).toBe("portfolio");
    expect(strip.length).toBeGreaterThan(0);
    expect(strip.every((item) => item.label !== labels.familyWealth)).toBe(
      true,
    );
    expect(
      strip.some(
        (item) =>
          item.label.includes("Cash") || item.label === labels.readyToAssign,
      ),
    ).toBe(true);
  });

  it("adds cash under household ready-to-assign hero", () => {
    const input = baseInput({
      focus: "household",
      hasPortfolio: false,
      totalAum: null,
      dayChange: null,
      dayChangePct: null,
      treasury: null,
      trend: null,
    });
    const layout = resolveSnapshotLayout(input);
    const body = resolveSnapshotBodyColumns(input, layout);
    const strip = buildSnapshotKpiStrip(input, layout, labels, {
      dualColumns: body.dualColumns,
    });
    expect(layout.heroKind).toBe("ready_to_assign");
    expect(strip.some((item) => item.label.includes("Cash"))).toBe(true);
  });
});
