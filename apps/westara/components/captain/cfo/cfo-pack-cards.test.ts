import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  gravityCompanionHintLine,
  runwayMonthsValueLine,
  savingsRateCompanionHints,
  topSpendValueLine,
} from "@/components/captain/cfo/cfo-pack-cards";
import { formatSpendMultipleFigure } from "@/lib/captain/bridge/bridge-cashflow-glance-truth-shared";
import { readBridgePageSources } from "@/lib/captain/bridge/bridge-page-sources-test-helpers";
import { aggregateCategorySummary } from "@/lib/captain/budget/budget-category-summary-shared";
import type { BudgetCategoryBreakdown } from "@/lib/captain/budget/budget-shared";
import { splitNumericText } from "@/lib/captain/core/formatted-amount-shared";

describe("savingsRateCompanionHints", () => {
  it("shows only 30d on phone when both windows exist", () => {
    expect(
      savingsRateCompanionHints({
        d30: "30d −7,3%",
        d365: "365d −189,3%",
      }),
    ).toEqual({
      phone: "30d −7,3%",
      desktop: "30d −7,3% · 365d −189,3%",
    });
  });

  it("falls back to 365d on phone when 30d is missing", () => {
    expect(
      savingsRateCompanionHints({
        d30: null,
        d365: "365d −189,3%",
      }),
    ).toEqual({
      phone: "365d −189,3%",
      desktop: "365d −189,3%",
    });
  });

  it("returns nulls when neither window exists", () => {
    expect(savingsRateCompanionHints({ d30: null, d365: null })).toEqual({
      phone: null,
      desktop: null,
    });
  });
});

describe("runwayMonthsValueLine", () => {
  it("folds the unit onto the figure", () => {
    expect(runwayMonthsValueLine(0.6, "Monate", "de-DE")).toBe("0,6 Monate");
    expect(runwayMonthsValueLine(3, "months", "en-DE")).toBe("3 months");
  });

  it("keeps the runway decimal comma optical like savings %", () => {
    expect(
      splitNumericText(runwayMonthsValueLine(0.4, "months", "de-DE")),
    ).toEqual([
      { kind: "amount", text: "0,4" },
      { kind: "text", text: " months" },
    ]);
  });
});

describe("topSpendValueLine", () => {
  it("puts the share before the category title", () => {
    expect(topSpendValueLine("Rent", 67.8, "de-DE")).toBe("67,8\u00a0% Rent");
  });

  it("localizes the category title when a label fn is passed", () => {
    expect(
      topSpendValueLine("Rent", 67.8, "de-DE", (category) =>
        category === "Rent" ? "Miete" : category,
      ),
    ).toBe("67,8\u00a0% Miete");
  });
});

describe("gravityCompanionHintLine", () => {
  it("lists only the runners-up so the leader % is not repeated", () => {
    expect(
      gravityCompanionHintLine(
        [
          { category: "Rent", weightPct: 67.8, variance: 0 },
          { category: "Childcare & School", weightPct: 15.3, variance: 0 },
          { category: "Entertainment & Sports", weightPct: 8.2, variance: 0 },
        ],
        "de-DE",
      ),
    ).toBe(
      "Childcare & School 15,3\u00a0% · Entertainment & Sports 8,2\u00a0%",
    );
  });

  it("localizes companion category titles", () => {
    const labels: Record<string, string> = {
      Rent: "Miete",
      "Childcare & School": "Kita & Schule",
      "Entertainment & Sports": "Freizeit & Sport",
    };
    expect(
      gravityCompanionHintLine(
        [
          { category: "Rent", weightPct: 67.8, variance: 0 },
          { category: "Childcare & School", weightPct: 15.3, variance: 0 },
          { category: "Entertainment & Sports", weightPct: 8.2, variance: 0 },
        ],
        "de-DE",
        (category) => labels[category] ?? category,
      ),
    ).toBe("Kita & Schule 15,3\u00a0% · Freizeit & Sport 8,2\u00a0%");
  });

  it("returns undefined when there is only a leader", () => {
    expect(
      gravityCompanionHintLine(
        [{ category: "Rent", weightPct: 67.8, variance: 0 }],
        "de-DE",
      ),
    ).toBeUndefined();
  });
});

describe("formatSpendMultipleFigure", () => {
  it("formats the spend×income glance figure once", () => {
    expect(formatSpendMultipleFigure(5, "de-DE")).toBe("5");
    expect(formatSpendMultipleFigure(2.5, "de-DE")).toBe("2,5");
  });
});

describe("Top spend filter scope", () => {
  function breakdown(
    partial: Partial<BudgetCategoryBreakdown> &
      Pick<BudgetCategoryBreakdown, "id" | "category" | "flow">,
  ): BudgetCategoryBreakdown {
    return {
      entryKind: "variable",
      recurrence: null,
      planned: 0,
      actual: 0,
      variance: 0,
      sharePct: 0,
      spentPct: null,
      notes: null,
      ...partial,
    };
  }

  /**
   * Same composition as the Spend category list (aggregate → spending rows
   * with actuals → booking counts). Kept inline so the relationship stays
   * executable without rendering the table.
   */
  function composeSpendCategoryList(
    categories: BudgetCategoryBreakdown[],
    bookingCounts: ReadonlyMap<string, number> | null,
  ) {
    return aggregateCategorySummary(categories)
      .filter((row) => row.flow === "expense" && row.actual > 0)
      .sort((a, b) => b.actual - a.actual)
      .map((row) => ({
        category: row.category,
        actual: row.actual,
        bookingCount:
          bookingCounts == null ? null : (bookingCounts.get(row.category) ?? 0),
      }));
  }

  it("derives Actuals spend mix from the viewed period rows, not the live calendar month", () => {
    const spend = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-deep-dive.tsx",
      ),
      "utf8",
    );
    const table = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-category-summary-table.tsx",
      ),
      "utf8",
    );
    const page = readFileSync(
      path.join(process.cwd(), "app/(captain)/budget/spend/page.tsx"),
      "utf8",
    );
    expect(spend).toContain("buildCategoryBreakdown(scopeEntries)");
    expect(spend).toContain("categories={categories}");
    expect(spend).toContain("revealActualsBookings");
    expect(spend).toContain("bookingCounts={categoryBookingCounts}");
    // Connected wiring: the list reads the viewed-period aggregate, not an
    // empty/unrelated array.
    expect(table).toContain("aggregateCategorySummary(categories)");
    expect(page).not.toContain("getCfoPackSnapshot");
    expect(page).not.toContain("currentBudgetCalendarPeriod");
  });

  it("composes the spend category list from the viewed-period aggregate with booking counts", () => {
    const viewed = [
      breakdown({
        id: "v-rent",
        category: "Rent",
        flow: "expense",
        planned: 1000,
        actual: 1100,
        spentPct: 110,
      }),
      breakdown({
        id: "v-food-a",
        category: "Food",
        flow: "expense",
        planned: 200,
        actual: 180,
      }),
      breakdown({
        id: "v-food-b",
        category: "Food",
        flow: "expense",
        planned: 50,
        actual: 70,
      }),
      breakdown({
        id: "v-salary",
        category: "Salary",
        flow: "income",
        planned: 3000,
        actual: 3000,
        spentPct: 100,
      }),
    ];
    const liveCalendar = [
      breakdown({
        id: "l-travel",
        category: "Travel",
        flow: "expense",
        planned: 50,
        actual: 9999,
      }),
    ];
    const bookingCounts = new Map([
      ["Rent", 2],
      ["Food", 5],
    ]);

    const legend = composeSpendCategoryList(viewed, bookingCounts);
    expect(legend.length).toBeGreaterThan(0);
    expect(legend.map((row) => row.category)).toEqual(["Rent", "Food"]);
    expect(legend.find((row) => row.category === "Rent")).toMatchObject({
      actual: 1100,
      bookingCount: 2,
    });
    expect(legend.find((row) => row.category === "Food")).toMatchObject({
      actual: 250,
      bookingCount: 5,
    });
    expect(legend.some((row) => row.category === "Salary")).toBe(false);

    // Empty / wrong period must not look like the viewed-period legend.
    expect(composeSpendCategoryList([], bookingCounts)).toEqual([]);
    const wrongPeriod = composeSpendCategoryList(liveCalendar, bookingCounts);
    expect(wrongPeriod.map((row) => row.category)).toEqual(["Travel"]);
    expect(wrongPeriod.map((row) => row.category)).not.toEqual(
      legend.map((row) => row.category),
    );
    expect(wrongPeriod[0]?.actual).not.toBe(
      legend.find((row) => row.category === "Rent")?.actual,
    );
  });

  it("loads Übersicht cashflow + CFO pack with the Me / person / All filter", () => {
    const bridge = readBridgePageSources();
    const recap = readFileSync(
      path.join(process.cwd(), "lib/captain/bridge/bridge-monthly-recap.ts"),
      "utf8",
    );
    const aggregator = readFileSync(
      path.join(process.cwd(), "lib/captain/bridge/bridge-morning-snapshot.ts"),
      "utf8",
    );
    expect(bridge).toContain("loadBridgeMorningSnapshot(");
    expect(bridge).toContain("personFilter");
    expect(aggregator).toContain("getBridgeMonthlyRecapSnapshot(");
    expect(aggregator).toContain("buildCfoPackFromBudgetSnapshot(");
    expect(recap).toContain("resolveTopExpenseCategory(previousMonthRows)");
    expect(recap).toContain("resolveTopExpenseCategories(monthRows)");
    expect(recap).toContain(
      'buildCategoryGravityFromBudgetRows(previousMonthRows, "expense")',
    );
    expect(recap).toMatch(
      /buildCategoryGravityFromBudgetRows\(\s*monthRows,\s*"expense",?\s*\)/,
    );
    expect(recap).not.toContain("resolveAttentionExpenseCategory");
    const overview = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-cashflow-overview.tsx",
      ),
      "utf8",
    );
    expect(overview).toContain("const { categoryLabel } = useBudgetCopy()");
    // Top-Ausgabe left the Haushalt dashboard (Kategorien shows it); the
    // pack's 90 days and runway are one line in the Sparquote card.
    expect(overview).not.toContain("CfoPackTopSpendCard");
    expect(overview).toContain("cfoPackGlanceTexts(");
    expect(overview).toContain("RunwayGlance");
    // Kategorien and the gauge key name categories in the reader's language.
    expect(overview).toContain("categoryLabel={categoryLabel}");
    expect(overview).not.toContain("amountLabel=");
    expect(overview).not.toContain("resolveBridgeCashflowTopSpendTile");
  });
});
