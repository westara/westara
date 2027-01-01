import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { varianceClass } from "@/components/captain/budget/budget-category-summary-paint";

import {
  actualsFlowBesideTransferCategory,
  actualsFlowJumpScrollBehavior,
  adjacentActualsCategories,
  aggregateCategorySummary,
  budgetActualsFlowChapterTitle,
  budgetCategoryOffPlanPct,
  budgetCategoryPlanMeterPct,
  budgetCategoryPlanMeterTone,
  budgetCategoryPlanPctLabel,
  categorySummaryPlanLinesHint,
  collapseBudgetCategoryBreakdown,
  defaultCategorySummarySort,
  filterBudgetCategoryBreakdown,
  filterCategorySummaryRows,
  isActualsCategoryRowSelected,
  isCategoryOffPlan,
  nextActualsCategoryFlowFilter,
  nextActualsFlowFromKpi,
  nextSpendFilterOnFlowChange,
  parseCategoryFilterParam,
  partitionBudgetCategoriesByActual,
  primaryCategoryFilter,
  sectionTotals,
  serializeCategoryFilterParam,
  shouldRevealActualsBookings,
  shouldShowActualsTransferRow,
  sortBudgetCategoriesForActualsDisplay,
  sortCategorySummaryRows,
  splitCategorySummaryRowsByBooking,
} from "@/lib/captain/budget/budget-category-summary-shared";
import type { BudgetCategoryBreakdown } from "@/lib/captain/budget/budget-shared";

function row(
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

describe("aggregateCategorySummary", () => {
  it("folds multi-line plan entries into one row per category", () => {
    const summary = aggregateCategorySummary([
      row({
        id: "1",
        category: "Groceries",
        flow: "expense",
        planned: 200,
        actual: 250,
        sharePct: 50,
        spentPct: 125,
      }),
      row({
        id: "2",
        category: "Groceries",
        flow: "expense",
        planned: 50,
        actual: 0,
        sharePct: 0,
        spentPct: 0,
      }),
      row({
        id: "3",
        category: "Salary",
        flow: "income",
        planned: 3000,
        actual: 3000,
        sharePct: 100,
        spentPct: 100,
      }),
    ]);

    const groceries = summary.find((r) => r.category === "Groceries");
    expect(groceries).toMatchObject({
      planned: 250,
      actual: 250,
      variance: 0,
      lineCount: 2,
      planLineCount: 2,
      monthCount: 1,
      flow: "expense",
    });
    expect(groceries?.spentPct).toBe(100);
    expect(summary.find((r) => r.category === "Salary")?.sharePct).toBe(100);
  });

  it("does not count auto-rollup rows as extra plan lines", () => {
    const summary = aggregateCategorySummary([
      row({
        id: "plan",
        category: "Groceries",
        flow: "expense",
        month: 1,
        planned: 200,
        actual: 0,
      }),
      row({
        id: "rollup",
        category: "Groceries",
        flow: "expense",
        month: 1,
        notes: "Auto-rollup from transactions",
        planned: 0,
        actual: 180,
      }),
    ]);
    const groceries = summary.find((r) => r.category === "Groceries");
    expect(groceries).toMatchObject({
      lineCount: 2,
      planLineCount: 1,
      monthCount: 1,
      actual: 180,
      planned: 200,
    });
  });

  it("counts distinct months across a year fold", () => {
    const summary = aggregateCategorySummary([
      row({
        id: "jan",
        category: "Salary — Full-time",
        flow: "income",
        month: 1,
        planned: 3000,
        actual: 3000,
      }),
      row({
        id: "feb",
        category: "Salary — Full-time",
        flow: "income",
        month: 2,
        planned: 3000,
        actual: 3000,
      }),
    ]);
    expect(summary[0]).toMatchObject({
      planLineCount: 2,
      monthCount: 2,
      lineCount: 2,
    });
  });

  it("recalculates share within each flow", () => {
    const summary = aggregateCategorySummary([
      row({
        id: "a",
        category: "Housing",
        flow: "expense",
        planned: 1000,
        actual: 600,
      }),
      row({
        id: "b",
        category: "Food",
        flow: "expense",
        planned: 400,
        actual: 400,
      }),
    ]);
    const housing = summary.find((r) => r.category === "Housing");
    const food = summary.find((r) => r.category === "Food");
    expect(housing?.sharePct).toBe(60);
    expect(food?.sharePct).toBe(40);
    const thirds = aggregateCategorySummary([
      row({ id: "a3", category: "A", flow: "expense", actual: 10 }),
      row({ id: "b3", category: "B", flow: "expense", actual: 10 }),
      row({ id: "c3", category: "C", flow: "expense", actual: 10 }),
    ]);
    const thirdShares = thirds.map((row) => row.sharePct).sort();
    expect(thirdShares).toEqual([33.3, 33.3, 33.4]);
  });
});

describe("filterCategorySummaryRows", () => {
  const rows = aggregateCategorySummary([
    row({
      id: "1",
      category: "Housing",
      flow: "expense",
      planned: 100,
      actual: 100,
    }),
    row({
      id: "2",
      category: "Salary",
      flow: "income",
      planned: 2000,
      actual: 2000,
    }),
  ]);
  const label = (c: string) => c;

  it("filters by flow", () => {
    expect(
      filterCategorySummaryRows(rows, {
        flowFilter: "income",

        categoryLabel: label,
      }),
    ).toHaveLength(1);
  });

  it("filters off-plan only", () => {
    const mixed = aggregateCategorySummary([
      row({
        id: "1",
        category: "Housing",
        flow: "expense",
        planned: 100,
        actual: 150,
      }),
      row({
        id: "2",
        category: "Food",
        flow: "expense",
        planned: 100,
        actual: 80,
      }),
      row({
        id: "3",
        category: "Salary",
        flow: "income",
        planned: 2000,
        actual: 1800,
      }),
    ]);
    const off = filterCategorySummaryRows(mixed, {
      flowFilter: "all",
      categoryLabel: label,
      offPlanOnly: true,
    });
    expect(off.map((r) => r.category).sort()).toEqual(["Housing", "Salary"]);
    const food = mixed.find((r) => r.category === "Food");
    expect(food).toBeDefined();
    expect(isCategoryOffPlan(food as (typeof mixed)[number])).toBe(false);
  });
});

describe("filterBudgetCategoryBreakdown", () => {
  it("filters breakdown lines by flow and off-plan", () => {
    const lines = [
      row({
        id: "1",
        category: "Housing",
        flow: "expense",
        planned: 100,
        actual: 150,
      }),
      row({
        id: "2",
        category: "Salary",
        flow: "income",
        planned: 2000,
        actual: 2000,
      }),
    ];
    expect(
      filterBudgetCategoryBreakdown(lines, { flowFilter: "expense" }),
    ).toHaveLength(1);
    expect(
      filterBudgetCategoryBreakdown(lines, {
        flowFilter: "all",
        offPlanOnly: true,
      }).map((r) => r.category),
    ).toEqual(["Housing"]);
  });
});

describe("partitionBudgetCategoriesByActual", () => {
  it("keeps logged actuals and counts empty tiles", () => {
    const split = partitionBudgetCategoriesByActual([
      row({
        id: "1",
        category: "Housing",
        flow: "expense",
        actual: 150,
      }),
      row({
        id: "2",
        category: "Food",
        flow: "expense",
        actual: 0,
      }),
      row({
        id: "3",
        category: "Salary",
        flow: "income",
        actual: 2000,
      }),
    ]);
    expect(split.withActual.map((r) => r.category)).toEqual([
      "Housing",
      "Salary",
    ]);
    expect(split.withoutCount).toBe(1);
  });
});

describe("category filter URL helpers (multi-ready)", () => {
  it("parses and serializes comma-joined categories", () => {
    expect(parseCategoryFilterParam("Groceries,Housing")).toEqual([
      "Groceries",
      "Housing",
    ]);
    expect(serializeCategoryFilterParam(["Groceries", "Housing"])).toBe(
      "Groceries,Housing",
    );
    expect(primaryCategoryFilter(["Groceries", "Housing"])).toBe("Groceries");
    expect(serializeCategoryFilterParam([])).toBeNull();
  });
});

describe("budgetActualsFlowChapterTitle", () => {
  it("uses month grammar for a single month and year grammar for Alle", () => {
    const titleMonth = (scope: string, month: string) => `${scope} in ${month}`;
    const titleYear = (scope: string, year: number) => `${scope} in ${year}`;
    expect(
      budgetActualsFlowChapterTitle({
        flowLabel: "Income",
        yearAll: false,
        monthShortLabel: "Aug",
        year: 2026,
        titleMonth,
        titleYear,
      }),
    ).toBe("Income in Aug");
    expect(
      budgetActualsFlowChapterTitle({
        flowLabel: "Expenses",
        yearAll: true,
        monthShortLabel: "2026",
        year: 2026,
        titleMonth,
        titleYear,
      }),
    ).toBe("Expenses in 2026");
  });
});

describe("categorySummaryPlanLinesHint", () => {
  it("hides year-all month folds and the normal plan+rollup pair", () => {
    expect(
      categorySummaryPlanLinesHint({ planLineCount: 12, monthCount: 12 }),
    ).toBeNull();
    expect(
      categorySummaryPlanLinesHint({ planLineCount: 1, monthCount: 1 }),
    ).toBeNull();
    expect(
      categorySummaryPlanLinesHint({ planLineCount: 0, monthCount: 1 }),
    ).toBeNull();
  });

  it("surfaces same-month extra plan lines only", () => {
    expect(
      categorySummaryPlanLinesHint({ planLineCount: 2, monthCount: 1 }),
    ).toBe(2);
    expect(
      categorySummaryPlanLinesHint({ planLineCount: 3, monthCount: 1 }),
    ).toBe(3);
  });
});

describe("collapseBudgetCategoryBreakdown", () => {
  it("merges multi-month lines into one card per category", () => {
    const collapsed = collapseBudgetCategoryBreakdown([
      row({
        id: "1",
        category: "Groceries",
        flow: "expense",
        planned: 100,
        actual: 80,
      }),
      row({
        id: "2",
        category: "Groceries",
        flow: "expense",
        planned: 100,
        actual: 90,
      }),
      row({
        id: "3",
        category: "Salary — Full-time",
        flow: "income",
        planned: 3000,
        actual: 3000,
      }),
    ]);
    expect(collapsed).toHaveLength(2);
    const groceries = collapsed.find((c) => c.category === "Groceries");
    expect(groceries?.planned).toBe(200);
    expect(groceries?.actual).toBe(170);
  });
});

describe("budgetCategoryPlanMeterPct", () => {
  it("is empty when there is no plan", () => {
    expect(budgetCategoryPlanMeterPct(null)).toBe(0);
    expect(budgetCategoryPlanMeterPct(undefined)).toBe(0);
  });

  it("caps visual fill at 100 while preserving over-plan via color/aria", () => {
    expect(budgetCategoryPlanMeterPct(40)).toBe(40);
    expect(budgetCategoryPlanMeterPct(140)).toBe(100);
  });
});

describe("budgetCategoryPlanMeterTone", () => {
  it("stays muted on plan, including 100%", () => {
    expect(budgetCategoryPlanMeterTone(null, "expense")).toBe("muted");
    expect(budgetCategoryPlanMeterTone(85, "expense")).toBe("muted");
    expect(budgetCategoryPlanMeterTone(100, "expense")).toBe("muted");
    expect(budgetCategoryPlanMeterTone(100, "income")).toBe("muted");
  });

  it("colors only over plan", () => {
    expect(budgetCategoryPlanMeterTone(101, "expense")).toBe("over-expense");
    expect(budgetCategoryPlanMeterTone(140, "income")).toBe("over-income");
  });
});

describe("budgetCategoryPlanPctLabel", () => {
  it("returns a rounded percent or null when there is no plan", () => {
    expect(budgetCategoryPlanPctLabel(null)).toBeNull();
    expect(budgetCategoryPlanPctLabel(40.4)).toBe("40\u00a0%");
    expect(budgetCategoryPlanPctLabel(234.2)).toBe("234\u00a0%");
  });
});

describe("budgetCategoryOffPlanPct", () => {
  it("hides on-plan 100% and missing plans", () => {
    expect(budgetCategoryOffPlanPct(null)).toBeNull();
    expect(budgetCategoryOffPlanPct(Number.NaN)).toBeNull();
    expect(budgetCategoryOffPlanPct(100)).toBeNull();
    expect(budgetCategoryOffPlanPct(100.4)).toBeNull();
    expect(budgetCategoryOffPlanPct(99.6)).toBeNull();
  });

  it("keeps under-plan and over-plan as rounded integers", () => {
    expect(budgetCategoryOffPlanPct(40.4)).toBe(40);
    expect(budgetCategoryOffPlanPct(99.4)).toBe(99);
    expect(budgetCategoryOffPlanPct(100.5)).toBe(101);
    expect(budgetCategoryOffPlanPct(234.2)).toBe(234);
  });
});

describe("sortCategorySummaryRows + sectionTotals", () => {
  const rows = aggregateCategorySummary([
    row({
      id: "1",
      category: "B",
      flow: "expense",
      planned: 100,
      actual: 50,
    }),
    row({
      id: "2",
      category: "A",
      flow: "expense",
      planned: 200,
      actual: 200,
    }),
  ]);

  it("sorts by actual desc", () => {
    const sorted = sortCategorySummaryRows(rows, "actual", true, (c) => c);
    expect(sorted.map((r) => r.category)).toEqual(["A", "B"]);
  });

  it("orders every row by the column, including catch-all and fixed", () => {
    const mixed = aggregateCategorySummary([
      row({
        id: "misc",
        category: "Miscellaneous",
        flow: "expense",
        planned: 20,
        actual: 999,
      }),
      row({
        id: "groc",
        category: "Groceries",
        flow: "expense",
        planned: 1124.65,
        actual: 500,
      }),
      row({
        id: "rent",
        category: "Rent",
        flow: "expense",
        planned: 10,
        actual: 10,
      }),
      row({
        id: "util",
        category: "Utilities",
        flow: "expense",
        planned: 80,
        actual: 80,
      }),
      row({
        id: "other",
        category: "Other",
        flow: "income",
        planned: 0,
        actual: 50,
      }),
      row({
        id: "sal",
        category: "Salary — Full-time",
        flow: "income",
        planned: 3000,
        actual: 3000,
      }),
      row({
        id: "div",
        category: "Dividends & Interest",
        flow: "income",
        planned: 100,
        actual: 100,
      }),
    ]);

    const byActual = defaultCategorySummarySort(mixed, (c) => c);
    expect(
      byActual.filter((r) => r.flow === "expense").map((r) => r.category),
    ).toEqual(["Miscellaneous", "Groceries", "Utilities", "Rent"]);
    expect(
      byActual.filter((r) => r.flow === "income").map((r) => r.category),
    ).toEqual(["Salary — Full-time", "Dividends & Interest", "Other"]);

    const byVarianceDesc = sortCategorySummaryRows(
      mixed,
      "variance",
      true,
      (c) => c,
    );
    expect(
      byVarianceDesc.filter((r) => r.flow === "expense").map((r) => r.category),
    ).toEqual(["Miscellaneous", "Rent", "Utilities", "Groceries"]);

    const byCategory = sortCategorySummaryRows(
      mixed,
      "category",
      false,
      (c) => c,
    );
    expect(
      byCategory.filter((r) => r.flow === "expense").map((r) => r.category),
    ).toEqual(["Groceries", "Miscellaneous", "Rent", "Utilities"]);
  });

  it("sums section totals", () => {
    expect(sectionTotals(rows)).toEqual({
      planned: 300,
      actual: 250,
      variance: -50,
      spentPct: (250 / 300) * 100,
    });
  });
});

describe("nextActualsCategoryFlowFilter", () => {
  it("scopes Other to the clicked flow and clears on a second click", () => {
    expect(
      nextActualsCategoryFlowFilter(
        { category: null, flow: "all" },
        { category: "Other", flow: "income" },
      ),
    ).toEqual({ category: "Other", flow: "income" });
    expect(
      nextActualsCategoryFlowFilter(
        { category: "Other", flow: "income" },
        { category: "Other", flow: "expense" },
      ),
    ).toEqual({ category: "Other", flow: "expense" });
    expect(
      nextActualsCategoryFlowFilter(
        { category: "Other", flow: "expense" },
        { category: "Other", flow: "expense" },
      ),
    ).toEqual({ category: null, flow: "all" });
  });
});

describe("varianceClass", () => {
  it("uses crimson only when the variance is the bad direction", () => {
    expect(varianceClass(-20, "expense", 100)).toBe("text-muted-foreground");
    expect(varianceClass(20, "expense", 100)).toBe(
      "text-[var(--captain-crimson)]",
    );
    expect(varianceClass(20, "income", 100)).toBe("text-muted-foreground");
    expect(varianceClass(-20, "income", 100)).toBe(
      "text-[var(--captain-crimson)]",
    );
    expect(varianceClass(0, "expense", 100)).toBe("text-muted-foreground");
    expect(varianceClass(-20, "expense", 0)).toBe("text-muted-foreground");
  });

  it("keeps the of-plan percent and drops the tiny meter", () => {
    const table = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-category-summary-table.tsx",
      ),
      "utf8",
    );
    expect(table).not.toContain("<Progress");
    expect(table).toContain("view.spentPct");
    expect(table).toContain("quiet");
  });
});

describe("nextSpendFilterOnFlowChange", () => {
  it("clears the category when Alle / Einnahmen / Ausgaben changes", () => {
    expect(
      nextSpendFilterOnFlowChange(
        { category: "Other", flow: "expense" },
        "income",
      ),
    ).toEqual({ category: null, flow: "income" });
    expect(
      nextSpendFilterOnFlowChange(
        { category: "Other", flow: "expense" },
        "all",
      ),
    ).toEqual({ category: null, flow: "all" });
  });

  it("keeps Auswahl when the same flow chip is pressed again", () => {
    expect(
      nextSpendFilterOnFlowChange(
        { category: "Other", flow: "expense" },
        "expense",
      ),
    ).toEqual({ category: "Other", flow: "expense" });
  });
});

describe("actuals transfer row", () => {
  it("keeps Alle while Kontotransfer is selected", () => {
    expect(
      actualsFlowBesideTransferCategory("Account transfer", "expense"),
    ).toBe("all");
    expect(actualsFlowBesideTransferCategory("Groceries", "expense")).toBe(
      "expense",
    );
  });

  it("shows the row only on Alle when the period has bookings", () => {
    expect(
      shouldShowActualsTransferRow({
        flowFilter: "all",
        offPlanOnly: false,
        count: 2,
      }),
    ).toBe(true);
    expect(
      shouldShowActualsTransferRow({
        flowFilter: "expense",
        offPlanOnly: false,
        count: 2,
      }),
    ).toBe(false);
    expect(
      shouldShowActualsTransferRow({
        flowFilter: "all",
        offPlanOnly: true,
        count: 2,
      }),
    ).toBe(false);
    expect(
      shouldShowActualsTransferRow({
        flowFilter: "all",
        offPlanOnly: false,
        count: 0,
      }),
    ).toBe(false);
  });
});

describe("nextActualsFlowFromKpi", () => {
  it("sets income or expense and toggles back to all", () => {
    expect(nextActualsFlowFromKpi("all", "income")).toBe("income");
    expect(nextActualsFlowFromKpi("income", "income")).toBe("all");
    expect(nextActualsFlowFromKpi("income", "expense")).toBe("expense");
    expect(nextActualsFlowFromKpi("expense", "expense")).toBe("all");
  });
});

describe("actualsFlowJumpScrollBehavior", () => {
  it("uses instant scroll when reduced motion is on", () => {
    expect(actualsFlowJumpScrollBehavior(true)).toBe("auto");
    expect(actualsFlowJumpScrollBehavior(false)).toBe("smooth");
  });
});

describe("adjacentActualsCategories", () => {
  const items = [
    { category: "Salary", flow: "income" as const },
    { category: "Other", flow: "income" as const },
    { category: "Other", flow: "expense" as const },
    { category: "Rent", flow: "expense" as const },
  ];

  it("wraps and keeps Other income apart from Other expense", () => {
    expect(
      adjacentActualsCategories(items, {
        category: "Other",
        flow: "income",
      }),
    ).toEqual({
      prev: { category: "Salary", flow: "income" },
      next: { category: "Other", flow: "expense" },
    });
    expect(
      adjacentActualsCategories(items, { category: "Rent", flow: "expense" }),
    ).toEqual({
      prev: { category: "Other", flow: "expense" },
      next: { category: "Salary", flow: "income" },
    });
  });

  it("needs two items and a current match", () => {
    expect(
      adjacentActualsCategories(items.slice(0, 1), {
        category: "Salary",
        flow: "income",
      }),
    ).toEqual({ prev: null, next: null });
    expect(
      adjacentActualsCategories(items, {
        category: "Missing",
        flow: "expense",
      }),
    ).toEqual({ prev: null, next: null });
  });
});

describe("isActualsCategoryRowSelected", () => {
  it("does not select expense Other when income Other is active", () => {
    expect(
      isActualsCategoryRowSelected("Other", "income", {
        category: "Other",
        flow: "income",
      }),
    ).toBe(true);
    expect(
      isActualsCategoryRowSelected("Other", "income", {
        category: "Other",
        flow: "expense",
      }),
    ).toBe(false);
  });
});

describe("sortBudgetCategoriesForActualsDisplay", () => {
  it("orders the card gallery by actual, including catch-all", () => {
    const list = [
      row({ id: "m", category: "Miscellaneous", flow: "expense", actual: 900 }),
      row({ id: "g", category: "Groceries", flow: "expense", actual: 400 }),
      row({ id: "r", category: "Rent", flow: "expense", actual: 50 }),
    ];
    const sorted = sortBudgetCategoriesForActualsDisplay(list);
    expect(sorted.map((r) => r.category)).toEqual([
      "Miscellaneous",
      "Groceries",
      "Rent",
    ]);
  });
});

describe("splitCategorySummaryRowsByBooking", () => {
  const rows = [
    { category: "rent", actual: 1234.5 },
    { category: "clothing", actual: 0 },
    { category: "refunds", actual: -12 },
    { category: "fees", actual: 0 },
  ];

  it("folds rows with no booked amount and keeps order", () => {
    const split = splitCategorySummaryRowsByBooking(rows, (row) => row.actual);
    expect(split.booked.map((row) => row.category)).toEqual([
      "rent",
      "refunds",
    ]);
    expect(split.unbooked.map((row) => row.category)).toEqual([
      "clothing",
      "fees",
    ]);
  });

  it("keeps a pinned row visible even without bookings", () => {
    const split = splitCategorySummaryRowsByBooking(
      rows,
      (row) => row.actual,
      (row) => row.category === "fees",
    );
    expect(split.booked.map((row) => row.category)).toContain("fees");
    expect(split.unbooked.map((row) => row.category)).toEqual(["clothing"]);
  });
});

describe("shouldRevealActualsBookings", () => {
  const view = { top: 50, bottom: 850 };

  it("stays put while the bookings start in view", () => {
    expect(shouldRevealActualsBookings(60, view)).toBe(false);
    expect(shouldRevealActualsBookings(500, view)).toBe(false);
    expect(shouldRevealActualsBookings(null, view)).toBe(false);
  });

  it("moves when the reader is further down the page", () => {
    expect(shouldRevealActualsBookings(-900, view)).toBe(true);
  });

  it("moves when the list would only show at the bottom edge", () => {
    expect(shouldRevealActualsBookings(800, view)).toBe(true);
    expect(shouldRevealActualsBookings(1400, view)).toBe(true);
  });
});
