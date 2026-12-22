import { describe, expect, it } from "vitest";

import {
  buildHouseholdSnapshotPdf,
  householdSnapshotPdfLabelsFromCopy,
} from "@/lib/captain/bridge/household-snapshot-export";
import type { HouseholdSnapshotExportInput } from "@/lib/captain/bridge/household-snapshot-export-shared";
import { buildMonthPlanTableRows } from "@/lib/captain/bridge/household-snapshot-pdf-draw";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";

const labels = householdSnapshotPdfLabelsFromCopy(EN_FAMILY_WEALTH_COPY_EXPORT);

const fullInput: HouseholdSnapshotExportInput = {
  locale: "en",
  focus: "unified",
  hasPortfolio: true,
  hasHousehold: true,
  year: 2026,
  month: 3,
  monthLabel: "March 2026",
  householdName: "Muster household",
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
  monthOverMonthChip: "Better than last month",
  highlights: [
    { id: "household-income", label: "Income", value: "€6,500" },
    { id: "household-net", label: "Net", value: "€2,400" },
  ],
  encouragementLine: "On track this month.",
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
  openPnl: 8_200,
  openPnlPct: 3.4,
  realizedYtdPnl: 1_100,
  realizedYtdPct: 0.4,
  positionCount: 12,
  allocationHoldings: [
    {
      symbol: "VWCE",
      name: "FTSE All-World",
      value: 90_000,
      pct: 36,
      kind: "holding",
    },
    {
      symbol: "BTC",
      name: null,
      value: 40_000,
      pct: 16,
      kind: "btc",
    },
  ],
  topSpendCategories: [
    { category: "Groceries", actual: 890 },
    { category: "Rent", actual: 1_200 },
  ],
  cashflowYtd: {
    incomeActual: 19_500,
    expenseActual: 12_400,
    netActual: 7_100,
    expensePlanned: 13_500,
    expenseSpentPct: 91.9,
  },
  recentActivity: [
    {
      title: "Rewe",
      date: "2026-03-12",
      amount: -54,
      kind: "actuals",
    },
  ],
  dayDriverSymbols: ["VWCE", "AAPL"],
  marketAsOf: "2026-03-15",
  cashflowTrend: [
    { label: "Jan", netActual: 1_200 },
    { label: "Feb", netActual: 800 },
    { label: "Mar", netActual: 2_400 },
  ],
};

describe("buildHouseholdSnapshotPdf", () => {
  it("produces a non-empty PDF blob with a period filename", async () => {
    const result = await buildHouseholdSnapshotPdf(fullInput, labels);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.filename).toBe("family-snapshot-2026-03.pdf");
    expect(result.build.byteLength).toBeGreaterThan(2_000);
    expect(result.meta.kind).toBe("household_snapshot");
    const header = new Uint8Array(
      await result.build.blob.slice(0, 5).arrayBuffer(),
    );
    expect(String.fromCharCode(...header)).toBe("%PDF-");
    const text = new TextDecoder("latin1").decode(
      await result.build.blob.arrayBuffer(),
    );
    expect(text).toContain("Page 2 of 2");
    expect(text).toContain("March 2026");
    expect(text).not.toContain("On track this month");
    expect(text).toContain("VWCE");
    expect(buildMonthPlanTableRows(fullInput, labels)[0]?.[0]).toBe(
      labels.income,
    );
  });

  it("keeps activity on a dense briefing instead of dropping it", async () => {
    const dense: HouseholdSnapshotExportInput = {
      ...fullInput,
      allocationHoldings: Array.from({ length: 8 }, (_, i) => ({
        symbol: `EQ${i}`,
        name: `Holding ${i}`,
        value: 10_000 + i * 100,
        pct: 8,
        kind: "holding" as const,
      })),
      topSpendCategories: [
        { category: "Rent", actual: 2_000 },
        { category: "Groceries", actual: 890 },
        { category: "Transport", actual: 400 },
        { category: "Dining", actual: 300 },
        { category: "Utilities", actual: 250 },
      ],
      recentActivity: Array.from({ length: 5 }, (_, i) => ({
        title: i === 0 ? "Rewe dense" : `Payee ${i}`,
        date: "2026-03-12",
        amount: -20 - i,
        kind: "actuals" as const,
      })),
      illiquidFootnotes: [
        "Home · House · 2026-01-01",
        "Vehicle · Car · 2026-01-01",
      ],
    };
    const result = await buildHouseholdSnapshotPdf(dense, labels);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const text = new TextDecoder("latin1").decode(
      await result.build.blob.arrayBuffer(),
    );
    expect(text).toContain("Rewe dense");
  });

  it("builds a household-only snapshot without portfolio data", async () => {
    const householdOnly: HouseholdSnapshotExportInput = {
      ...fullInput,
      focus: "household",
      hasPortfolio: false,
      totalAum: null,
      dayChange: null,
      dayChangePct: null,
      treasury: null,
      trend: null,
    };
    const result = await buildHouseholdSnapshotPdf(householdOnly, labels);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.byteLength).toBeGreaterThan(1_000);
  });

  it("returns empty_rows without throwing", async () => {
    const result = await buildHouseholdSnapshotPdf(
      {
        ...fullInput,
        totalAum: null,
        cashOnHand: null,
        incomeActual: null,
        expenseActual: null,
        netActual: null,
        envelopeAvailable: null,
      },
      labels,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_rows");
  });

  it("builds from envelope-only signal", async () => {
    const result = await buildHouseholdSnapshotPdf(
      {
        ...fullInput,
        focus: "household",
        hasPortfolio: false,
        totalAum: null,
        dayChange: null,
        dayChangePct: null,
        cashOnHand: null,
        incomeActual: null,
        expenseActual: null,
        netActual: null,
        envelopeAvailable: 900,
        treasury: null,
        trend: null,
        highlights: [],
        encouragementLine: null,
      },
      labels,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.byteLength).toBeGreaterThan(800);
  });
});
