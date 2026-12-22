import { describe, expect, it } from "vitest";
import {
  ASK_WESTARA_RECAP_MAX_CASHFLOW_DRIVERS,
  ASK_WESTARA_RECAP_TOP_SPEND_LIMIT,
  bridgeMonthlyRecapTitle,
  bridgeMonthlyRecapTopCategoryCta,
  buildAskWestaraRecapDrivers,
  buildBridgeMonthlyRecapEncouragement,
  buildBridgeMonthlyRecapHighlights,
  buildMonthOverMonthChip,
  groupAskWestaraRecapDrivers,
  previousBudgetPeriod,
  resolveAttentionExpenseCategory,
  resolveBridgeMonthlyRecapActions,
  resolveTopExpenseCategories,
  resolveTopExpenseCategory,
} from "@/lib/captain/bridge/bridge-monthly-recap-shared";
import { budgetSpendCategoryHref } from "@/lib/captain/bridge/bridge-signals-shared";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import { formatEur } from "@/lib/captain/core/formatters";

describe("bridge-monthly-recap-shared", () => {
  it("builds household and portfolio highlights", () => {
    const highlights = buildBridgeMonthlyRecapHighlights({
      year: 2026,
      month: 7,
      hasHousehold: true,
      hasPortfolio: true,
      incomeActual: 4200,
      expenseActual: 2800,
      totalAum: 250_000,
      dayChangePct: 0.4,
      trendPct: 2.1,
      trendDirection: "up",
    });

    expect(highlights.some((row) => row.id === "household-net")).toBe(true);
    expect(highlights.some((row) => row.id === "portfolio-aum")).toBe(true);
    expect(highlights.length).toBeLessThanOrEqual(4);
  });

  it("omits today when there is no quoted day change", () => {
    const highlights = buildBridgeMonthlyRecapHighlights({
      year: 2026,
      month: 9,
      hasHousehold: false,
      hasPortfolio: true,
      incomeActual: 0,
      expenseActual: 0,
      totalAum: 3_598,
      dayChangePct: null,
      trendPct: -0.6,
      trendDirection: "down",
    });
    expect(highlights.some((row) => row.id === "portfolio-day")).toBe(false);
    expect(highlights.some((row) => row.id === "portfolio-trend")).toBe(true);
  });

  it("picks warm encouragement from household net", () => {
    expect(
      buildBridgeMonthlyRecapEncouragement({
        hasHousehold: true,
        hasPortfolio: false,
        incomeActual: 3000,
        expenseActual: 2000,
        dayChangePct: 0,
        trendDirection: "flat",
      }),
    ).toContain("ahead");
  });

  it("skips investment market language for household focus", () => {
    const line = buildBridgeMonthlyRecapEncouragement(
      {
        hasHousehold: true,
        hasPortfolio: true,
        incomeActual: 0,
        expenseActual: 0,
        dayChangePct: 1.2,
        trendDirection: "up",
      },
      undefined,
      "household",
    );
    expect(line).not.toMatch(/invest|market/i);
  });

  it("formats the recap title from month label", () => {
    expect(bridgeMonthlyRecapTitle("July")).toBe("July at a glance");
  });

  it("resolves the top expense category for one-tap Actuals drill-in", () => {
    expect(
      resolveTopExpenseCategory([
        { category: "Groceries", flow: "expense", actual: 120 },
        { category: "Dining", flow: "expense", actual: 260 },
        { category: "Salary", flow: "income", actual: 3000 },
      ]),
    ).toEqual({ category: "Dining", actual: 260 });
    expect(budgetSpendCategoryHref(2026, 7, "Dining")).toBe(
      "/budget/spend?year=2026&month=7&category=Dining",
    );
  });

  it("ranks the top three expense categories by actual spend", () => {
    expect(
      resolveTopExpenseCategories(
        [
          { category: "Dining", flow: "expense", actual: 260 },
          { category: "Groceries", flow: "expense", actual: 120 },
          { category: "Salary", flow: "income", actual: 3000 },
          { category: "Housing", flow: "expense", actual: 900 },
          { category: "Fun", flow: "expense", actual: 80 },
        ],
        ASK_WESTARA_RECAP_TOP_SPEND_LIMIT,
      ),
    ).toEqual([
      { category: "Housing", actual: 900 },
      { category: "Dining", actual: 260 },
      { category: "Groceries", actual: 120 },
    ]);
  });

  it("prioritizes the highest overspend vs plan for attention category", () => {
    expect(
      resolveAttentionExpenseCategory([
        {
          category: "Groceries",
          flow: "expense",
          planned: 400,
          actual: 420,
        },
        {
          category: "Dining",
          flow: "expense",
          planned: 200,
          actual: 350,
        },
        { category: "Salary", flow: "income", planned: 0, actual: 3000 },
      ]),
    ).toEqual({
      category: "Dining",
      actual: 350,
      planned: 200,
      variance: 150,
      reason: "overspend",
    });
  });

  it("falls back to highest spend with plan variance when nothing is over plan", () => {
    expect(
      resolveAttentionExpenseCategory([
        {
          category: "Groceries",
          flow: "expense",
          planned: 500,
          actual: 480,
        },
        {
          category: "Transport",
          flow: "expense",
          planned: 120,
          actual: 90,
        },
      ]),
    ).toEqual({
      category: "Groceries",
      actual: 480,
      planned: 500,
      variance: -20,
      reason: "high_spend_variance",
    });
  });

  it("falls back to highest absolute spend when no plan exists", () => {
    expect(
      resolveAttentionExpenseCategory([
        {
          category: "Misc",
          flow: "expense",
          planned: 0,
          actual: 75,
        },
        {
          category: "Kids",
          flow: "expense",
          planned: 0,
          actual: 140,
        },
      ]),
    ).toEqual({
      category: "Kids",
      actual: 140,
      planned: 0,
      variance: 140,
      reason: "top_spend",
    });
  });

  it("ignores account transfers when picking top expense categories", () => {
    expect(
      resolveTopExpenseCategory([
        { category: "Account transfer", flow: "expense", actual: 5000 },
        { category: "Groceries", flow: "expense", actual: 120 },
      ]),
    ).toEqual({ category: "Groceries", actual: 120 });
  });

  it("rolls back to December when resolving the previous budget period", () => {
    expect(previousBudgetPeriod(2026, 1)).toEqual({ year: 2025, month: 12 });
    expect(previousBudgetPeriod(2026, 7)).toEqual({ year: 2026, month: 6 });
  });

  it("shows a spend comparison chip when this month is materially lower", () => {
    const chip = buildMonthOverMonthChip(
      [{ category: "Groceries", flow: "expense", actual: 1400, planned: 1500 }],
      [{ category: "Groceries", flow: "expense", actual: 1480, planned: 1500 }],
      undefined,
      "de-DE",
    );
    expect(chip).toMatch(/1\.400/);
    expect(chip).toMatch(/1\.480/);
    expect(chip).toMatch(/last month/i);
  });

  it("prefers a savings headline when the gap vs last month is large", () => {
    const chip = buildMonthOverMonthChip(
      [{ category: "Groceries", flow: "expense", actual: 1240, planned: 1500 }],
      [{ category: "Groceries", flow: "expense", actual: 1480, planned: 1500 }],
    );
    expect(chip).toMatch(/240/);
    expect(chip).toMatch(/better than last month/i);
  });

  it("hides the chip when spend rose or either month lacks enough data", () => {
    expect(
      buildMonthOverMonthChip(
        [
          {
            category: "Groceries",
            flow: "expense",
            actual: 1600,
            planned: 1500,
          },
        ],
        [
          {
            category: "Groceries",
            flow: "expense",
            actual: 1480,
            planned: 1500,
          },
        ],
      ),
    ).toBeNull();
    expect(
      buildMonthOverMonthChip(
        [{ category: "Groceries", flow: "expense", actual: 80, planned: 100 }],
        [
          {
            category: "Groceries",
            flow: "expense",
            actual: 1480,
            planned: 1500,
          },
        ],
      ),
    ).toBeNull();
  });

  it("shows a plan turnaround chip when last month overspent and this month is on track", () => {
    const chip = buildMonthOverMonthChip(
      [{ category: "Groceries", flow: "expense", actual: 1080, planned: 1100 }],
      [{ category: "Groceries", flow: "expense", actual: 1100, planned: 1000 }],
    );
    expect(chip).toMatch(/on track vs plan/i);
  });

  it("builds a specific top-category CTA when the label is short", () => {
    expect(bridgeMonthlyRecapTopCategoryCta("Groceries")).toBe("See Groceries");
    expect(bridgeMonthlyRecapTopCategoryCta(null)).toBe(
      EN_FAMILY_WEALTH_COPY_EXPORT.monthlyRecapTopCategoryCta,
    );
    expect(
      bridgeMonthlyRecapTopCategoryCta(
        "Very long discretionary household category name",
      ),
    ).toBe(EN_FAMILY_WEALTH_COPY_EXPORT.monthlyRecapTopCategoryCta);
  });

  it("resolves one gold primary + at most one secondary for household recap", () => {
    const withTop = resolveBridgeMonthlyRecapActions({
      year: 2026,
      month: 7,
      hasHousehold: true,
      hasPortfolio: true,
      topExpenseCategory: "Groceries",
      snapshotEligible: true,
    });
    expect(withTop).toHaveLength(2);
    expect(withTop[0]).toMatchObject({
      kind: "actuals",
      emphasis: "primary",
      href: "/budget/spend?year=2026&month=7",
    });
    expect(withTop[1]).toMatchObject({
      kind: "topCategory",
      emphasis: "secondary",
    });
    expect(withTop[1]?.kind === "topCategory" && withTop[1].href).toContain(
      "category=Groceries",
    );

    const withSnapshotShare = resolveBridgeMonthlyRecapActions({
      year: 2026,
      month: 7,
      hasHousehold: true,
      hasPortfolio: true,
      topExpenseCategory: null,
      snapshotEligible: true,
      canShareSnapshot: true,
    });
    expect(withSnapshotShare).toEqual([
      expect.objectContaining({ kind: "actuals", emphasis: "primary" }),
      expect.objectContaining({
        kind: "snapshot",
        emphasis: "secondary",
        label: EN_FAMILY_WEALTH_COPY_EXPORT.monthlyRecapSnapshotShareCta,
      }),
    ]);

    const withSnapshotDownload = resolveBridgeMonthlyRecapActions({
      year: 2026,
      month: 7,
      hasHousehold: true,
      hasPortfolio: true,
      topExpenseCategory: null,
      snapshotEligible: true,
      canShareSnapshot: false,
    });
    expect(withSnapshotDownload[1]).toMatchObject({
      kind: "snapshot",
      label: EN_FAMILY_WEALTH_COPY_EXPORT.monthlyRecapSnapshotDownloadCta,
    });

    const householdPortfolioNoTop = resolveBridgeMonthlyRecapActions({
      year: 2026,
      month: 7,
      hasHousehold: true,
      hasPortfolio: true,
      topExpenseCategory: null,
      snapshotEligible: false,
    });
    expect(householdPortfolioNoTop).toEqual([
      expect.objectContaining({ kind: "actuals", emphasis: "primary" }),
      expect.objectContaining({
        kind: "reports",
        emphasis: "secondary",
        href: "/reports/realized",
        label: EN_FAMILY_WEALTH_COPY_EXPORT.monthlyRecapReportsCta,
      }),
    ]);
  });

  it("resolves investment report as primary for portfolio-only recap", () => {
    const actions = resolveBridgeMonthlyRecapActions({
      year: 2026,
      month: 7,
      hasHousehold: false,
      hasPortfolio: true,
      topExpenseCategory: null,
    });
    expect(actions).toEqual([
      {
        kind: "reports",
        emphasis: "primary",
        href: "/reports/realized",
        label: EN_FAMILY_WEALTH_COPY_EXPORT.monthlyRecapReportsCta,
      },
    ]);
  });

  it("returns no navigation actions when neither household nor portfolio signal", () => {
    expect(
      resolveBridgeMonthlyRecapActions({
        year: 2026,
        month: 7,
        hasHousehold: false,
        hasPortfolio: false,
        topExpenseCategory: null,
      }),
    ).toEqual([]);
  });

  it("keeps cashflow, top spend, and movers in separate recap groups", () => {
    const highlights = buildBridgeMonthlyRecapHighlights({
      year: 2026,
      month: 8,
      hasHousehold: true,
      hasPortfolio: true,
      incomeActual: 4200,
      expenseActual: 2800,
      totalAum: 250_000,
      dayChangePct: 0.4,
      trendPct: 2.1,
      trendDirection: "up",
    });
    const drivers = buildAskWestaraRecapDrivers({
      recap: {
        highlights,
        monthOverMonthChip: "Spent less than last month",
        topExpenseCategory: "Groceries",
        topExpenseActual: 640,
        topSpendCategories: [
          { category: "Entertainment & Sport", actual: 16337 },
          { category: "Housing", actual: 4200 },
          { category: "Groceries", actual: 640 },
        ],
        monthLabel: "August",
      },
      dayDriverSymbols: ["VWCE", "AAPL", "MSFT"],
    });
    const cashflow = drivers.filter((row) => row.group === "cashflow");
    expect(cashflow.length).toBeGreaterThan(0);
    expect(cashflow.length).toBeLessThanOrEqual(
      ASK_WESTARA_RECAP_MAX_CASHFLOW_DRIVERS,
    );
    expect(cashflow.map((row) => row.id)).toContain("household-net");
    expect(cashflow.every((row) => row.source === "monthly-recap")).toBe(true);
    expect(drivers.some((row) => row.id === "portfolio-aum")).toBe(false);

    const categories = drivers.filter((row) => row.group === "categories");
    expect(categories.map((row) => row.label)).toEqual([
      "Entertainment & Sport",
      "Housing",
      "Groceries",
    ]);
    const netIndex = drivers.findIndex((row) => row.id === "household-net");
    const firstCategory = drivers.findIndex(
      (row) => row.group === "categories",
    );
    expect(netIndex).toBeGreaterThanOrEqual(0);
    expect(firstCategory).toBeGreaterThan(netIndex);

    const groups = groupAskWestaraRecapDrivers(drivers);
    expect(groups.map((group) => group.id)).toEqual([
      "cashflow",
      "categories",
      "markets",
    ]);
    const movers = drivers.find((row) => row.id === "day-drivers");
    expect(movers?.group).toBe("markets");
    expect(movers?.label).toBe("Today");
    expect(movers?.value).toBe("VWCE · AAPL · MSFT");
  });

  it("splits Ask recap month-over-month into a short label and a money value", () => {
    const drivers = buildAskWestaraRecapDrivers({
      recap: {
        highlights: [],
        monthOverMonthChip: "€240 better than last month",
        monthOverMonthAmount: 240,
        topExpenseCategory: null,
        topExpenseActual: null,
        monthLabel: "August",
      },
      formatLocale: "de-DE",
    });
    const mom = drivers.find((row) => row.id === "month-over-month");
    expect(mom?.label).toBe("vs. letzter Monat");
    expect(mom?.value).toBe(formatEur(240, true, "de-DE"));
  });

  it("formats Ask recap money with the UI formatLocale", () => {
    const recap = {
      highlights: [],
      monthOverMonthChip: null,
      topExpenseCategory: "Groceries",
      topExpenseActual: 640,
      monthLabel: "August",
    };
    const de = buildAskWestaraRecapDrivers({
      recap,
      formatLocale: "de-DE",
    }).find((row) => row.id === "top-spend-0");
    expect(de?.value).toBe(formatEur(640, true, "de-DE"));
  });

  it("returns no recap drivers when the existing helpers are empty", () => {
    expect(
      buildAskWestaraRecapDrivers({
        recap: {
          highlights: [],
          monthOverMonthChip: null,
          topExpenseCategory: null,
          topExpenseActual: null,
          monthLabel: "August",
        },
      }),
    ).toEqual([]);
  });
});
