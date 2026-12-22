import { describe, expect, it } from "vitest";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import {
  buildCategoryActivity,
  buildCategoryBreakdown,
  buildMonthlyTrend,
  buildRecentActivity,
  buildYearForecastTable,
  expandRecurrencePlanned,
  filterBudgetByYearMonth,
  forecastTableHasMultiplePeople,
  incomeForecastDisplayLines,
  monthLabel,
  spendProgressPct,
  summarizeMonthCashFlow,
  summarizeMonthTotals,
} from "@/lib/captain/budget/budget-shared";

const rows: BudgetEntryRow[] = [
  {
    id: "1",
    year: 2025,
    month: 1,
    category: "Housing",
    flow: "expense",
    entryKind: "fixed",
    recurrence: "monthly",
    planned: 1000,
    actual: 950,
    variance: -50,
    notes: null,
    updatedAt: "2025-01-15T10:00:00.000Z",
  },
  {
    id: "2",
    year: 2025,
    month: 1,
    category: "Food",
    flow: "expense",
    entryKind: "variable",
    recurrence: null,
    planned: 400,
    actual: 500,
    variance: 100,
    notes: "Groceries",
    updatedAt: "2025-01-20T10:00:00.000Z",
  },
  {
    id: "3",
    year: 2025,
    month: 2,
    category: "Housing",
    flow: "expense",
    entryKind: "fixed",
    recurrence: "monthly",
    planned: 1000,
    actual: 1000,
    variance: 0,
    notes: null,
    updatedAt: "2025-02-10T10:00:00.000Z",
  },
];

describe("monthLabel", () => {
  it("pins English September for en-DE (hydration-safe)", () => {
    expect(monthLabel(9, "en-DE")).toBe("Sep");
    expect(monthLabel(9, "en")).toBe("Sep");
  });
});

describe("spendProgressPct", () => {
  it("returns null when planned is zero", () => {
    expect(spendProgressPct(100, 0)).toBeNull();
  });

  it("caps at 200%", () => {
    expect(spendProgressPct(300, 100)).toBe(200);
  });
});

describe("summarizeMonthTotals", () => {
  it("aggregates January 2025", () => {
    const jan = filterBudgetByYearMonth(rows, 2025, 1);
    expect(summarizeMonthTotals(jan)).toEqual({
      planned: 1400,
      actual: 1450,
      variance: 50,
      spentPct: expect.closeTo(103.57, 1),
      categoryCount: 2,
    });
  });
});

describe("summarizeMonthCashFlow", () => {
  it("excludes account transfers from income, spending, and net", () => {
    const monthRows: BudgetEntryRow[] = [
      {
        id: "income",
        year: 2026,
        month: 7,
        category: "Salary — Full-time",
        flow: "income",
        entryKind: "fixed",
        recurrence: "monthly",
        planned: 4000,
        actual: 4000,
        variance: 0,
        notes: null,
      },
      {
        id: "groceries",
        year: 2026,
        month: 7,
        category: "Groceries",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        planned: 500,
        actual: 300,
        variance: -200,
        notes: null,
      },
      {
        id: "transfer-out",
        year: 2026,
        month: 7,
        category: "Account transfer",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        planned: 0,
        actual: 2500,
        variance: 2500,
        notes: null,
      },
      {
        id: "transfer-in",
        year: 2026,
        month: 7,
        category: "Account transfer",
        flow: "income",
        entryKind: "one_time",
        recurrence: null,
        planned: 0,
        actual: 2500,
        variance: 2500,
        notes: null,
      },
    ];

    expect(summarizeMonthCashFlow(monthRows)).toEqual({
      incomePlanned: 4000,
      incomeActual: 4000,
      expensePlanned: 500,
      expenseActual: 300,
      netPlanned: 3500,
      netActual: 3700,
      netVariance: 200,
      expenseSpentPct: 60,
      categoryCount: 2,
    });
  });
});

describe("buildCategoryBreakdown", () => {
  it("sorts by actual spend and computes share", () => {
    const jan = filterBudgetByYearMonth(rows, 2025, 1);
    const breakdown = buildCategoryBreakdown(jan);
    expect(breakdown[0]?.category).toBe("Housing");
    expect(breakdown[0]?.sharePct).toBeCloseTo(65.5, 0);
    expect(breakdown[1]?.category).toBe("Food");
    expect(breakdown[1]?.spentPct).toBe(125);
  });

  it("filters out ghost zero auto-rollup markers (0/0) from cards", () => {
    const ghost = {
      id: "ghost",
      year: 2025,
      month: 1,
      category: "Groceries",
      flow: "expense" as const,
      entryKind: "variable" as const,
      recurrence: null,
      planned: 0,
      actual: 0,
      variance: 0,
      notes: "Auto-rollup from transactions",
    };
    const withGhost = [...rows, ghost];
    const jan = filterBudgetByYearMonth(withGhost, 2025, 1);
    const breakdown = buildCategoryBreakdown(jan);
    // ghost should be excluded even though it matches the month filter
    expect(breakdown.some((b) => b.id === "ghost")).toBe(false);
    // real ones still present
    expect(breakdown.some((b) => b.category === "Housing")).toBe(true);
  });
});

describe("buildMonthlyTrend", () => {
  it("returns ordered months for the year", () => {
    expect(buildMonthlyTrend(rows, 2025)).toEqual([
      {
        year: 2025,
        month: 1,
        label: "Jan",
        planned: 1400,
        actual: 1450,
        incomePlanned: 0,
        incomeActual: 0,
      },
      {
        year: 2025,
        month: 2,
        label: "Feb",
        planned: 1000,
        actual: 1000,
        incomePlanned: 0,
        incomeActual: 0,
      },
    ]);
  });

  it("aggregates income and expense per month", () => {
    const mixed: BudgetEntryRow[] = [
      ...rows,
      {
        id: "income-1",
        year: 2025,
        month: 1,
        category: "Salary",
        flow: "income",
        entryKind: "fixed",
        recurrence: "monthly",
        planned: 5000,
        actual: 5100,
        variance: 100,
        notes: null,
        updatedAt: "2025-01-05T10:00:00.000Z",
      },
    ];
    expect(buildMonthlyTrend(mixed, 2025)[0]).toMatchObject({
      month: 1,
      planned: 1400,
      actual: 1450,
      incomePlanned: 5000,
      incomeActual: 5100,
    });
  });
  it("labels months in the UI locale (de: Mär, Mai, Okt, Dez)", () => {
    const months: BudgetEntryRow[] = [3, 5, 10, 12].map((month) => ({
      ...rows[0],
      id: `m${month}`,
      year: 2026,
      month,
    }));
    expect(buildMonthlyTrend(months, 2026, "de").map((p) => p.label)).toEqual([
      "Mär",
      "Mai",
      "Okt",
      "Dez",
    ]);
    // Without a locale the labels stay English (the old Actuals default).
    expect(buildMonthlyTrend(months, 2026).map((p) => p.label)).toEqual([
      "Mar",
      "May",
      "Oct",
      "Dec",
    ]);
  });
});

describe("buildRecentActivity", () => {
  it("prefers newer periods and limits rows", () => {
    const activity = buildRecentActivity(rows, 2);
    expect(activity).toHaveLength(2);
    expect(activity[0]?.month).toBe(2);
    expect(activity[0]?.periodLabel).toBe("Feb 2025");
  });
});

describe("buildCategoryActivity", () => {
  it("returns all matching rows for anchor year and prior year", () => {
    const extended: BudgetEntryRow[] = [
      ...rows,
      {
        id: "4",
        year: 2024,
        month: 12,
        category: "Housing",
        flow: "expense",
        entryKind: "fixed",
        recurrence: "monthly",
        planned: 1000,
        actual: 980,
        variance: -20,
        notes: null,
        updatedAt: "2024-12-10T10:00:00.000Z",
      },
      {
        id: "5",
        year: 2023,
        month: 6,
        category: "Housing",
        flow: "expense",
        entryKind: "fixed",
        recurrence: "monthly",
        planned: 900,
        actual: 900,
        variance: 0,
        notes: null,
        updatedAt: "2023-06-10T10:00:00.000Z",
      },
    ];

    const activity = buildCategoryActivity(extended, "Housing", 2025);
    expect(activity).toHaveLength(3);
    expect(activity.map((row) => row.year)).toEqual([2025, 2025, 2024]);
    expect(activity.every((row) => row.category === "Housing")).toBe(true);
  });
});

describe("expandRecurrencePlanned", () => {
  it("spreads quarterly amounts from the anchor month", () => {
    expect(expandRecurrencePlanned(2, "quarterly", 300)).toEqual({
      2: 300,
      5: 300,
      8: 300,
      11: 300,
    });
  });
});

describe("buildYearForecastTable", () => {
  it("keeps the same category as separate lines per person", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "a",
          year: 2025,
          month: 1,
          category: "Groceries",
          flow: "expense",
          entryKind: "variable",
          recurrence: null,
          planned: 100,
          actual: 0,
          variance: -100,
          notes: null,
          userId: "user-a",
        },
        {
          id: "b",
          year: 2025,
          month: 1,
          category: "Groceries",
          flow: "expense",
          entryKind: "variable",
          recurrence: null,
          planned: 40,
          actual: 0,
          variance: -40,
          notes: null,
          userId: "user-b",
        },
      ],
      2025,
    );
    expect(forecast.expense.variable).toHaveLength(2);
    expect(forecast.expense.variable.map((line) => line.annualPlanned)).toEqual(
      [100, 40],
    );
    expect(forecastTableHasMultiplePeople(forecast)).toBe(true);
  });

  it("groups fixed expense lines by recurrence", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "q1",
          year: 2025,
          month: 2,
          category: "Transport",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 300,
          actual: 0,
          variance: 0,
          notes: null,
        },
      ],
      2025,
    );
    expect(forecast.expense.fixed[0]?.annualPlanned).toBe(1200);
    expect(forecast.expense.fixed[0]?.byMonth[2]).toBe(300);
    expect(forecast.expense.fixed[0]?.byMonth[5]).toBe(300);
  });

  it("does not stack spreads when a cadence line has a row per billed month", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "q-mar",
          year: 2026,
          month: 3,
          category: "Insurance",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 300,
          actual: 300,
          variance: 0,
          notes: "From actuals",
        },
        {
          id: "q-jun",
          year: 2026,
          month: 6,
          category: "Insurance",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 300,
          actual: 0,
          variance: -300,
          notes: "Projected",
        },
        {
          id: "q-sep",
          year: 2026,
          month: 9,
          category: "Insurance",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 300,
          actual: 0,
          variance: -300,
          notes: "Projected",
        },
        {
          id: "q-dec",
          year: 2026,
          month: 12,
          category: "Insurance",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 300,
          actual: 0,
          variance: -300,
          notes: "Projected",
        },
      ],
      2026,
    );
    const line = forecast.expense.fixed[0];
    expect(line?.annualPlanned).toBe(1200);
    expect(line?.byMonth[3]).toBe(300);
    expect(line?.byMonth[6]).toBe(300);
    expect(line?.byMonth[9]).toBe(300);
    expect(line?.byMonth[12]).toBe(300);
    expect(line?.byMonth[4] ?? 0).toBe(0);
  });

  it("fills remaining quarterly holes from the latest prior amount", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "q-mar",
          year: 2026,
          month: 3,
          category: "Insurance",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 280,
          actual: 280,
          variance: 0,
          notes: null,
        },
        {
          id: "q-jun",
          year: 2026,
          month: 6,
          category: "Insurance",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 310,
          actual: 310,
          variance: 0,
          notes: null,
        },
      ],
      2026,
    );
    const line = forecast.expense.fixed[0];
    expect(line?.byMonth[3]).toBe(280);
    expect(line?.byMonth[6]).toBe(310);
    expect(line?.byMonth[9]).toBe(310);
    expect(line?.byMonth[12]).toBe(310);
    expect(line?.annualPlanned).toBe(1210);
  });

  it("does not stack half-yearly rows that already occupy both billed months", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "h-feb",
          year: 2026,
          month: 2,
          category: "Insurance",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "half_yearly",
          planned: 900,
          actual: 900,
          variance: 0,
          notes: null,
        },
        {
          id: "h-aug",
          year: 2026,
          month: 8,
          category: "Insurance",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "half_yearly",
          planned: 900,
          actual: 0,
          variance: -900,
          notes: null,
        },
      ],
      2026,
    );
    const line = forecast.expense.fixed[0];
    expect(line?.byMonth[2]).toBe(900);
    expect(line?.byMonth[8]).toBe(900);
    expect(line?.annualPlanned).toBe(1800);
  });

  it("computes net surplus from income and expenses", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "inc",
          year: 2025,
          month: 1,
          category: "Salary — Full-time",
          flow: "income",
          entryKind: "fixed",
          recurrence: "monthly",
          planned: 5000,
          actual: 0,
          variance: 0,
          notes: null,
        },
        {
          id: "exp",
          year: 2025,
          month: 1,
          category: "Rent",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "monthly",
          planned: 1500,
          actual: 0,
          variance: 0,
          notes: null,
        },
      ],
      2025,
    );
    expect(forecast.income.annualPlanned).toBe(5000);
    expect(forecast.expense.annualPlanned).toBe(1500);
    expect(forecast.netAnnual).toBe(3500);
  });

  it("shows income variable rollup plan lines in the income display helper", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "rollup-salary",
          year: 2025,
          month: 1,
          category: "Salary — Full-time",
          flow: "income",
          entryKind: "variable",
          recurrence: null,
          planned: 4200,
          actual: 4100,
          variance: -100,
          notes: "Auto-rollup from transactions",
        },
        {
          id: "fixed-salary",
          year: 2025,
          month: 2,
          category: "Salary — Part-time",
          flow: "income",
          entryKind: "fixed",
          recurrence: "monthly",
          planned: 800,
          actual: 0,
          variance: -800,
          notes: null,
        },
      ],
      2025,
    );
    const lines = incomeForecastDisplayLines(forecast.income);
    expect(lines).toHaveLength(2);
    expect(lines.map((line) => line.category).sort()).toEqual([
      "Salary — Full-time",
      "Salary — Part-time",
    ]);
    expect(forecast.income.fixed).toHaveLength(1);
    expect(forecast.income.variable).toHaveLength(1);
  });

  it("shows starter skeleton lines even when annual planned is zero", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "skeleton-rent",
          year: 2025,
          month: 1,
          category: "Rent",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "monthly",
          planned: 0,
          actual: 0,
          variance: 0,
          notes: "Starter plan line — fill in your amount",
        },
      ],
      2025,
    );
    expect(forecast.expense.fixed).toHaveLength(1);
    expect(forecast.expense.fixed[0]?.category).toBe("Rent");
    expect(forecast.expense.fixed[0]?.starterSkeleton).toBe(true);
  });

  it("hides forecast lines with zero annual planned (e.g. cleared plan rows)", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "cleared",
          year: 2025,
          month: 3,
          category: "Food",
          flow: "expense",
          entryKind: "variable",
          recurrence: null,
          planned: 0,
          actual: 120,
          variance: 120,
          notes: "Auto-rollup from transactions",
        },
        {
          id: "active",
          year: 2025,
          month: 1,
          category: "Rent",
          flow: "expense",
          entryKind: "fixed",
          recurrence: "monthly",
          planned: 900,
          actual: 0,
          variance: -900,
          notes: null,
        },
      ],
      2025,
    );
    expect(forecast.expense.variable).toHaveLength(0);
    expect(forecast.expense.fixed).toHaveLength(1);
  });

  it("retains per-month notes metadata on forecast lines", () => {
    const forecast = buildYearForecastTable(
      [
        {
          id: "food-jan",
          year: 2025,
          month: 1,
          category: "Food",
          flow: "expense",
          entryKind: "variable",
          recurrence: null,
          planned: 400,
          actual: 0,
          variance: 0,
          notes: "Groceries",
        },
      ],
      2025,
    );
    const line = forecast.expense.variable[0];
    expect(line?.byMonthMeta[1]?.notes).toBe("Groceries");
    expect(line?.byMonthMeta[1]?.entryId).toBe("food-jan");
  });
});
