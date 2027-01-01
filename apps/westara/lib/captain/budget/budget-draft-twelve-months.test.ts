/** The draft reads the last twelve complete months, across the new year. */
import { describe, expect, it } from "vitest";

import { BANK_CSV_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/ai/bank-csv-shared";
import {
  budgetDraftBasis,
  budgetDraftCalendarYearBasis,
} from "@/lib/captain/budget/budget-draft-basis-shared";
import {
  BUDGET_DRAFT_DEFAULT_OPTIONS,
  type BudgetDraftFromActualsOptions,
  buildBudgetDraftFromActualsPlan,
  canOpenBudgetDraftFromActuals,
} from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

type Spec = Partial<BudgetEntryRow> & { at: string };

/** `at` is `YYYY-MM`. */
function row({ at, ...rest }: Spec): BudgetEntryRow {
  const [year = 0, month = 0] = at.split("-").map(Number);
  const category = rest.category ?? "Groceries";
  return {
    id: `${at}-${category}-${rest.entryKind ?? "variable"}`,
    year,
    month,
    category,
    flow: "expense",
    entryKind: "variable",
    recurrence: null,
    planned: 0,
    actual: 0,
    variance: 0,
    notes: null,
    ...rest,
  };
}

/** One row a month from `from` to `to`, both `YYYY-MM`. */
function monthly(from: string, to: string, spec: Omit<Spec, "at">) {
  const [fy = 0, fm = 0] = from.split("-").map(Number);
  const [ty = 0, tm = 0] = to.split("-").map(Number);
  const out: BudgetEntryRow[] = [];
  for (let key = fy * 12 + fm - 1; key <= ty * 12 + tm - 1; key++) {
    const at = `${Math.floor(key / 12)}-${(key % 12) + 1}`;
    out.push(row({ at, ...spec }));
  }
  return out;
}

const RENT = {
  category: "Rent",
  entryKind: "fixed",
  recurrence: "monthly",
} as const;
const INSURANCE = {
  category: "Insurance",
  entryKind: "fixed",
  recurrence: "yearly",
} as const;

function draft(
  rows: BudgetEntryRow[],
  year: number,
  now: string,
  options: Partial<BudgetDraftFromActualsOptions> = {},
) {
  const [currentYear, currentMonth] = now.split("-").map(Number);
  const plan = buildBudgetDraftFromActualsPlan(rows, year, {
    ...BUDGET_DRAFT_DEFAULT_OPTIONS,
    currentYear,
    currentMonth,
    ...options,
  });
  const of = (category: string) =>
    plan.lines
      .filter((line) => line.category === category && line.source !== "clear")
      .map((line) => [line.month, line.planned] as const);
  const sum = (category: string) =>
    Math.round(of(category).reduce((all, [, amount]) => all + amount, 0));
  return { plan, of, sum };
}

describe("budgetDraftBasis", () => {
  it("is the twelve complete months before the running one", () => {
    const basis = budgetDraftBasis(
      monthly("2026-09", "2027-01", { actual: 10 }),
      { year: 2027, month: 1 },
    );
    expect(basis.months[0]).toEqual({ year: 2026, month: 1, covered: false });
    expect(basis.months[11]).toEqual({ year: 2026, month: 12, covered: true });
    expect(basis.coveredCount).toBe(4);
    expect(new Set(basis.months.map(({ month }) => month)).size).toBe(12);
  });

  it("takes the running month in only when asked", () => {
    const rows = [row({ at: "2026-6", actual: 10 })];
    const now = { year: 2026, month: 6 };
    expect(budgetDraftBasis(rows, now).coveredCount).toBe(0);
    const basis = budgetDraftBasis(rows, now, true);
    expect(basis.months[0]).toEqual({ year: 2025, month: 7, covered: false });
    expect(basis.coveredCount).toBe(1);
  });

  it("does not count plans or transfers between own accounts", () => {
    const rows = [
      row({ at: "2026-1", planned: 50 }),
      row({
        at: "2026-2",
        actual: 50,
        category: BANK_CSV_ACCOUNT_TRANSFER_CATEGORY,
      }),
    ];
    expect(budgetDraftCalendarYearBasis(rows, 2026).coveredCount).toBe(0);
  });
});

describe("a draft from the last twelve months", () => {
  it("plans a new year in January from the year before", () => {
    const rows = [
      ...monthly("2026-01", "2026-12", { actual: 400 }),
      ...monthly("2026-01", "2026-12", { ...RENT, actual: 1200 }),
      row({ at: "2026-10", ...INSURANCE, actual: 600 }),
    ];
    const { of, sum } = draft(rows, 2027, "2027-1");
    expect(sum("Groceries")).toBe(4800);
    expect(sum("Rent")).toBe(14_400);
    expect(of("Insurance")).toEqual([[10, 600]]);
  });

  it("spreads a holiday over the year instead of repeating it monthly", () => {
    const rows = [
      ...monthly("2026-01", "2026-12", { actual: 400 }),
      row({ at: "2026-7", category: "Traveling", actual: 2000 }),
      row({ at: "2026-12", category: "Traveling", actual: 800 }),
    ];
    const thisYear = draft(rows, 2027, "2027-1");
    expect(thisYear.of("Traveling")).toHaveLength(12);
    expect(thisYear.of("Traveling")[0]).toEqual([1, 233.33]);
    expect(thisYear.sum("Traveling")).toBe(2800);

    // Next year copies the months: July and December, nothing between.
    const nextYear = draft(rows, 2028, "2027-1");
    expect(nextYear.of("Traveling")).toEqual([
      [7, 2000],
      [12, 800],
    ]);
  });

  it("keeps this year's bookings and fills the rest from twelve months", () => {
    const rows = [
      ...monthly("2025-09", "2025-12", { actual: 300 }),
      ...monthly("2026-01", "2026-08", { actual: 450 }),
      row({ at: "2026-9", actual: 20 }),
    ];
    const { of, plan } = draft(rows, 2026, "2026-9");
    expect(of("Groceries").slice(7)).toEqual([
      [8, 450],
      [9, 20],
      [10, 400],
      [11, 400],
      [12, 400],
    ]);
    expect(plan.stats.actualLineCount).toBe(9);
  });

  it("takes the newest rent, not last year's", () => {
    const rows = [
      ...monthly("2025-06", "2025-12", { ...RENT, actual: 1100 }),
      ...monthly("2026-01", "2026-05", { ...RENT, actual: 1250 }),
    ];
    const { of } = draft(rows, 2026, "2026-6");
    expect(of("Rent").every(([, amount]) => amount === 1250)).toBe(true);
  });

  it("finds the yearly bill that was last paid the year before", () => {
    const rows = [
      ...monthly("2025-04", "2026-03", { actual: 400 }),
      row({ at: "2025-10", ...INSURANCE, actual: 600 }),
    ];
    expect(draft(rows, 2026, "2026-4").of("Insurance")).toEqual([[10, 600]]);
    expect(draft(rows, 2027, "2026-4").of("Insurance")).toEqual([[10, 600]]);
  });

  it("plans a yearly bill once when its date moved, two bills twice", () => {
    const moved = [
      row({ at: "2025-11", ...INSURANCE, actual: 600 }),
      row({ at: "2026-10", ...INSURANCE, actual: 620 }),
    ];
    expect(draft(moved, 2027, "2026-11").of("Insurance")).toEqual([[10, 620]]);
    const two = [
      row({ at: "2026-1", ...INSURANCE, actual: 600 }),
      row({ at: "2026-7", ...INSURANCE, actual: 90 }),
    ];
    expect(draft(two, 2027, "2026-11").of("Insurance")).toEqual([
      [1, 600],
      [7, 90],
    ]);
  });

  it("does not plan a cancelled subscription at full price all year", () => {
    const rows = [
      ...monthly("2026-01", "2026-12", { actual: 400 }),
      ...monthly("2026-01", "2026-03", {
        ...RENT,
        category: "Subscriptions",
        actual: 12,
      }),
    ];
    expect(draft(rows, 2027, "2027-1").sum("Subscriptions")).toBe(36);
    expect(draft(rows, 2028, "2027-1").of("Subscriptions")).toEqual([
      [1, 12],
      [2, 12],
      [3, 12],
    ]);
  });

  it("does not carry last year's one-off cost into this year", () => {
    const oven = { category: "Projects", entryKind: "one_time" } as const;
    const rows = [
      row({ at: "2026-6", ...oven, actual: 900 }),
      row({ at: "2027-2", ...oven, actual: 50 }),
      ...monthly("2026-03", "2027-02", { actual: 400 }),
    ];
    expect(draft(rows, 2027, "2027-3").of("Projects")).toEqual([[2, 50]]);
    expect(draft(rows, 2028, "2027-3").of("Projects")).toEqual([[2, 50]]);
  });

  it("keeps one line when a category changed from variable to fixed", () => {
    const power = { category: "Utilities" } as const;
    const rows = [
      ...monthly("2025-07", "2025-12", { ...power, actual: 80 }),
      ...monthly("2026-01", "2026-06", { ...RENT, ...power, actual: 95 }),
    ];
    const { plan, of } = draft(rows, 2027, "2026-7");
    expect(of("Utilities")).toHaveLength(12);
    expect(new Set(plan.lines.map((line) => line.entryKind))).toEqual(
      new Set(["fixed"]),
    );
  });

  it("clears an old plan where nothing was spent, but never fills over it", () => {
    const rows = [
      ...monthly("2026-01", "2026-06", { actual: 400 }),
      row({ at: "2026-1", category: "Traveling", actual: 600 }),
      row({ at: "2026-3", category: "Traveling", planned: 600 }),
    ];
    const cleared = (mergeMode: "replace" | "fill_gaps") =>
      draft(rows, 2026, "2026-7", { mergeMode })
        .plan.lines.filter((line) => line.source === "clear")
        .map((line) => [line.category, line.month, line.planned]);
    expect(cleared("replace")).toEqual([["Traveling", 3, 0]]);
    expect(cleared("fill_gaps")).toEqual([]);
  });

  it("plans a salary or a nursery place that started in April in full", () => {
    const rows = [
      ...monthly("2026-01", "2026-12", { actual: 400 }),
      ...monthly("2026-04", "2026-12", {
        category: "Salary — Part-time",
        flow: "income",
        actual: 3000,
      }),
      ...monthly("2026-04", "2026-12", {
        category: "Childcare & School",
        actual: 250,
      }),
    ];
    for (const [category, amount, year] of [
      ["Salary — Part-time", 3000, 2027],
      ["Childcare & School", 250, 2027],
      ["Salary — Part-time", 3000, 2028],
      ["Childcare & School", 250, 2028],
    ] as const) {
      const { of } = draft(rows, year, "2027-1");
      expect(of(category)).toHaveLength(12);
      expect(of(category).every(([, planned]) => planned === amount)).toBe(
        true,
      );
    }
  });

  it("does not repeat a holiday first booked this month every month", () => {
    const rows = [
      ...monthly("2026-01", "2026-12", { actual: 400 }),
      row({ at: "2027-1", category: "Traveling", actual: 1200 }),
    ];
    const thisYear = draft(rows, 2027, "2027-1").of("Traveling");
    expect(thisYear.slice(0, 3)).toEqual([
      [1, 1200],
      [2, 100],
      [3, 100],
    ]);
    expect(draft(rows, 2028, "2027-1").of("Traveling")).toEqual([[1, 1200]]);
  });

  it("keeps two insurances apart, each at its own amount", () => {
    const rows = [
      ...monthly("2026-02", "2026-12", { actual: 400 }),
      row({ at: "2026-9", actual: 600, ...INSURANCE }),
      row({ at: "2027-1", actual: 90, ...INSURANCE }),
    ];
    const { of } = draft(rows, 2028, "2027-2");
    expect(of("Insurance")).toEqual([
      [1, 90],
      [9, 600],
    ]);
  });

  it("uses the running month while there is nothing else", () => {
    const rows = [row({ at: "2026-7", actual: 120 })];
    expect(draft(rows, 2027, "2026-7").sum("Groceries")).toBe(1440);
    expect(draft(rows, 2026, "2026-7").of("Groceries")).toHaveLength(12);
  });

  it("copies logged months only from the plan's own year", () => {
    const rows = monthly("2026-06", "2027-02", { actual: 400 });
    expect(
      draft(rows, 2027, "2027-3", { scopeMode: "actuals_only" }).of(
        "Groceries",
      ),
    ).toEqual([
      [1, 400],
      [2, 400],
    ]);
  });

  it("opens in January with last year's bookings alone", () => {
    const rows = [row({ at: "2026-5", actual: 10 })];
    expect(
      canOpenBudgetDraftFromActuals(rows, 2027, { year: 2027, month: 1 }),
    ).toBe(true);
    expect(
      canOpenBudgetDraftFromActuals([], 2027, { year: 2027, month: 1 }),
    ).toBe(false);
  });
});
