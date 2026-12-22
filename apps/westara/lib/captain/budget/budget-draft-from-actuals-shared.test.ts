import { describe, expect, it } from "vitest";

import { BANK_CSV_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/ai/bank-csv-shared";
import {
  BUDGET_DRAFT_DEFAULT_OPTIONS,
  budgetDraftToolbarBadge,
  budgetDraftYearOptions,
  buildBudgetDraftFromActualsPlan,
  computeBudgetDraftProjectedAmount,
  countBudgetPlannedInYear,
  formatBudgetDraftFromActualsMonthCoverage,
  isBudgetDraftVisibleLine,
  resolveBudgetDraftPlanned,
  resolveBudgetDraftSourceYear,
  resolveBudgetDraftTargetYear,
  summarizeBudgetDraftFromActualsTotals,
} from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import {
  type BudgetEntryRow,
  buildYearForecastTable,
} from "@/lib/captain/budget/budget-shared";

function row(
  partial: Partial<BudgetEntryRow> &
    Pick<BudgetEntryRow, "month" | "category" | "planned" | "actual">,
): BudgetEntryRow {
  return {
    id: partial.id ?? `row-${partial.month}-${partial.category}`,
    year: partial.year ?? 2026,
    flow: partial.flow ?? "expense",
    entryKind: partial.entryKind ?? "variable",
    recurrence: partial.recurrence ?? null,
    notes: null,
    variance: partial.actual - partial.planned,
    ...partial,
  };
}

const baseOptions = {
  ...BUDGET_DRAFT_DEFAULT_OPTIONS,
  scopeMode: "actuals_only" as const,
};

describe("buildBudgetDraftFromActualsPlan", () => {
  it("copies actuals into planned for the selected year", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({ month: 5, category: "Groceries", planned: 0, actual: 420 }),
        row({ month: 6, category: "Rent", planned: 100, actual: 950 }),
        row({
          month: 6,
          category: "Salary — Full-time",
          flow: "income",
          planned: 0,
          actual: 5000,
        }),
      ],
      2026,
      baseOptions,
    );

    expect(plan.lines).toHaveLength(3);
    expect(plan.lines.find((l) => l.category === "Groceries")?.planned).toBe(
      420,
    );
    expect(plan.lines.find((l) => l.category === "Groceries")?.source).toBe(
      "actual",
    );
    expect(plan.lines.find((l) => l.category === "Rent")?.planned).toBe(950);
  });

  it("skips lines with existing plan when fill_gaps", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [row({ month: 5, category: "Rent", planned: 800, actual: 950 })],
      2026,
      { ...baseOptions, mergeMode: "fill_gaps" },
    );

    expect(plan.lines).toHaveLength(0);
    expect(plan.skippedFillGapsCount).toBe(1);
  });

  it("can exclude account transfers", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 5,
          category: BANK_CSV_ACCOUNT_TRANSFER_CATEGORY,
          planned: 0,
          actual: 200,
        }),
      ],
      2026,
      baseOptions,
    );

    expect(plan.lines).toHaveLength(0);
    expect(plan.excludedTransferCount).toBe(1);
  });

  it("projects variable spending across empty months in full_year mode", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 1,
          category: "Groceries",
          entryKind: "variable",
          planned: 0,
          actual: 400,
        }),
        row({
          month: 2,
          category: "Groceries",
          entryKind: "variable",
          planned: 0,
          actual: 500,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "average",
      },
    );

    const groceries = plan.lines.filter((l) => l.category === "Groceries");
    expect(groceries).toHaveLength(12);
    expect(groceries.find((l) => l.month === 1)?.source).toBe("actual");
    expect(groceries.find((l) => l.month === 3)?.source).toBe("projected");
    expect(groceries.find((l) => l.month === 3)?.planned).toBe(450);
    expect(plan.stats.projectedLineCount).toBe(10);
    expect(plan.stats.actualLineCount).toBe(2);
  });

  it("repeats fixed bills for future months with by_entry_kind", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Rent",
          entryKind: "fixed",
          recurrence: "monthly",
          planned: 0,
          actual: 1200,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    const rent = plan.lines.filter((l) => l.category === "Rent");
    expect(rent).toHaveLength(12);
    expect(rent.find((l) => l.month === 3)?.source).toBe("actual");
    expect(rent.find((l) => l.month === 12)?.planned).toBe(1200);
    expect(rent.find((l) => l.month === 12)?.source).toBe("projected");
  });

  it("does not smear a yearly actual across the rest of the year", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 1,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "yearly",
          planned: 0,
          actual: 480,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    expect(plan.lines.filter(isBudgetDraftVisibleLine)).toHaveLength(1);
    expect(plan.lines[0]?.month).toBe(1);
    expect(plan.lines[0]?.planned).toBe(480);
    expect(plan.lines[0]?.source).toBe("actual");
    expect(plan.stats.projectedLineCount).toBe(0);
  });

  it("zeros leftover smeared months on replace for a yearly bill", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 1,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "yearly",
          planned: 480,
          actual: 480,
        }),
        row({
          id: "smear-feb",
          month: 2,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "yearly",
          planned: 480,
          actual: 0,
        }),
        row({
          id: "smear-mar",
          month: 3,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "yearly",
          planned: 480,
          actual: 0,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        mergeMode: "replace",
      },
    );

    const visible = plan.lines.filter(isBudgetDraftVisibleLine);
    expect(visible).toHaveLength(1);
    expect(visible[0]?.month).toBe(1);
    expect(plan.clearedLineCount).toBe(2);
    expect(
      plan.lines
        .filter((l) => l.source === "clear")
        .map((l) => l.month)
        .sort((a, b) => a - b),
    ).toEqual([2, 3]);
    expect(plan.lines.filter((l) => l.source === "clear")[0]?.planned).toBe(0);
  });

  it("does not zero leftover months when fill_gaps", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 1,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "yearly",
          planned: 480,
          actual: 480,
        }),
        row({
          month: 2,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "yearly",
          planned: 480,
          actual: 0,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        mergeMode: "fill_gaps",
      },
    );

    expect(plan.clearedLineCount).toBe(0);
    expect(plan.lines.some((l) => l.source === "clear")).toBe(false);
  });

  it("does not zero later cadence months when replace is logged-months only", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 300,
          actual: 300,
        }),
        row({
          id: "jun-plan",
          month: 6,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 300,
          actual: 0,
        }),
        row({
          id: "sep-plan",
          month: 9,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 300,
          actual: 0,
        }),
        row({
          id: "dec-plan",
          month: 12,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 300,
          actual: 0,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "actuals_only",
        mergeMode: "replace",
      },
    );

    expect(plan.clearedLineCount).toBe(0);
    expect(plan.lines.some((l) => l.source === "clear")).toBe(false);
    expect(plan.lines.map((l) => l.month).sort((a, b) => a - b)).toEqual([3]);
    expect(plan.lines[0]?.source).toBe("actual");
    expect(plan.lines[0]?.planned).toBe(300);
  });

  it("maps a quarterly draft onto the forecast table without stacking", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 0,
          actual: 300,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    const totals = summarizeBudgetDraftFromActualsTotals(plan);
    expect(totals.expensePlanned).toBe(1200);

    const entries: BudgetEntryRow[] = plan.lines
      .filter(isBudgetDraftVisibleLine)
      .map((line, index) => ({
        id: line.entryId ?? `draft-${index}`,
        year: line.year,
        month: line.month,
        category: line.category,
        flow: line.flow,
        entryKind: line.entryKind,
        recurrence: line.recurrence,
        planned: line.planned,
        actual: line.source === "actual" ? line.sourceActual : 0,
        variance: 0,
        notes: line.notes,
      }));

    const forecast = buildYearForecastTable(entries, 2026);
    const line = forecast.expense.fixed[0];
    expect(line?.annualPlanned).toBe(1200);
    expect(line?.byMonth[3]).toBe(300);
    expect(line?.byMonth[6]).toBe(300);
    expect(line?.byMonth[9]).toBe(300);
    expect(line?.byMonth[12]).toBe(300);
    expect(line?.annualPlanned).toBe(totals.expensePlanned);
  });

  it("projects quarterly bills onto remaining step months only", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 0,
          actual: 300,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    const months = plan.lines.map((l) => l.month).sort((a, b) => a - b);
    expect(months).toEqual([3, 6, 9, 12]);
    expect(plan.lines.find((l) => l.month === 3)?.source).toBe("actual");
    expect(plan.lines.find((l) => l.month === 3)?.planned).toBe(300);
    expect(plan.lines.find((l) => l.month === 6)?.source).toBe("projected");
    expect(plan.lines.find((l) => l.month === 6)?.planned).toBe(300);
    expect(plan.lines.find((l) => l.month === 4)).toBeUndefined();
  });

  it("keeps earlier quarterly actuals and projects from the last logged month", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 0,
          actual: 280,
        }),
        row({
          month: 6,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 0,
          actual: 310,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    const months = plan.lines.map((l) => l.month).sort((a, b) => a - b);
    expect(months).toEqual([3, 6, 9, 12]);
    expect(plan.lines.find((l) => l.month === 3)?.source).toBe("actual");
    expect(plan.lines.find((l) => l.month === 3)?.planned).toBe(280);
    expect(plan.lines.find((l) => l.month === 6)?.planned).toBe(310);
    expect(plan.lines.find((l) => l.month === 9)?.planned).toBe(310);
    expect(plan.lines.find((l) => l.month === 9)?.source).toBe("projected");
  });

  it("projects half-yearly bills onto the remaining step month only", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 2,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "half_yearly",
          planned: 0,
          actual: 900,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    const months = plan.lines.map((l) => l.month).sort((a, b) => a - b);
    expect(months).toEqual([2, 8]);
    expect(plan.lines.find((l) => l.month === 2)?.source).toBe("actual");
    expect(plan.lines.find((l) => l.month === 8)?.source).toBe("projected");
    expect(plan.lines.find((l) => l.month === 8)?.planned).toBe(900);
  });

  it("still fills empty months for fixed bills with no cadence", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 4,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: null,
          planned: 0,
          actual: 80,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    expect(plan.lines).toHaveLength(12);
    expect(plan.lines.find((l) => l.month === 4)?.source).toBe("actual");
    expect(plan.lines.find((l) => l.month === 5)?.source).toBe("projected");
    expect(plan.lines.find((l) => l.month === 5)?.planned).toBe(80);
  });

  it("does not project one-off lines into empty months", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 4,
          category: "Gifts",
          entryKind: "one_time",
          planned: 0,
          actual: 250,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
      },
    );

    expect(plan.lines).toHaveLength(1);
    expect(plan.lines[0]?.month).toBe(4);
    expect(plan.skippedOneTimeProjectionCount).toBe(11);
  });

  it("creates projected rows without an existing entry id", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 1,
          category: "Groceries",
          planned: 0,
          actual: 300,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "last_month",
      },
    );

    const projected = plan.lines.find((l) => l.month === 6);
    expect(projected?.entryId).toBeNull();
    expect(projected?.planned).toBe(300);
    expect(projected?.notes).toBe("Projected");
  });

  it("drafts next year from this year's actuals onto target-year months", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          year: 2026,
          month: 1,
          category: "Rent",
          entryKind: "fixed",
          recurrence: "monthly",
          planned: 0,
          actual: 1200,
        }),
        row({
          id: "next-jan",
          year: 2027,
          month: 1,
          category: "Rent",
          entryKind: "fixed",
          recurrence: "monthly",
          planned: 900,
          actual: 0,
        }),
      ],
      2027,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
        sourceYear: 2026,
        currentYear: 2026,
        currentMonth: 9,
      },
    );

    const rent = plan.lines.filter((l) => l.category === "Rent");
    expect(rent).toHaveLength(12);
    expect(rent.every((l) => l.year === 2027)).toBe(true);
    expect(rent.find((l) => l.month === 1)?.source).toBe("actual");
    expect(rent.find((l) => l.month === 1)?.planned).toBe(1200);
    expect(rent.find((l) => l.month === 1)?.entryId).toBe("next-jan");
    expect(rent.find((l) => l.month === 1)?.previousPlanned).toBe(900);
    expect(rent.find((l) => l.month === 2)?.source).toBe("projected");
    expect(rent.find((l) => l.month === 2)?.planned).toBe(1200);
    expect(rent.find((l) => l.month === 2)?.entryId).toBeNull();
  });

  it("fills the full-year quarterly grid from a late classified actual", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 9,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 0,
          actual: 300,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    const months = plan.lines.map((l) => l.month).sort((a, b) => a - b);
    expect(months).toEqual([3, 6, 9, 12]);
    expect(plan.lines.find((l) => l.month === 3)?.source).toBe("projected");
    expect(plan.lines.find((l) => l.month === 3)?.planned).toBe(300);
    expect(plan.lines.find((l) => l.month === 9)?.source).toBe("actual");
    expect(plan.lines.find((l) => l.month === 4)).toBeUndefined();
  });

  it("projects next-year quarterly months before the source anchor", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          year: 2026,
          month: 9,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "quarterly",
          planned: 0,
          actual: 300,
        }),
      ],
      2027,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
        sourceYear: 2026,
        currentYear: 2026,
        currentMonth: 9,
      },
    );

    const months = plan.lines.map((l) => l.month).sort((a, b) => a - b);
    expect(months).toEqual([3, 6, 9, 12]);
    expect(plan.lines.every((l) => l.year === 2027)).toBe(true);
    expect(plan.lines.find((l) => l.month === 3)?.planned).toBe(300);
    expect(plan.lines.find((l) => l.month === 6)?.planned).toBe(300);
  });

  it("does not smear variable quarterly insurance across every month", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Insurance",
          entryKind: "variable",
          planned: 0,
          actual: 280,
        }),
        row({
          month: 6,
          category: "Insurance",
          entryKind: "variable",
          planned: 0,
          actual: 310,
        }),
        row({
          month: 9,
          category: "Insurance",
          entryKind: "variable",
          planned: 0,
          actual: 300,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    const months = plan.lines.map((l) => l.month).sort((a, b) => a - b);
    expect(months).toEqual([3, 6, 9, 12]);
    expect(plan.lines.find((l) => l.month === 3)?.planned).toBe(280);
    expect(plan.lines.find((l) => l.month === 12)?.planned).toBe(300);
    expect(plan.lines.find((l) => l.month === 12)?.source).toBe("projected");
    expect(plan.lines.find((l) => l.month === 4)).toBeUndefined();
    expect(plan.lines.find((l) => l.month === 1)).toBeUndefined();
    expect(plan.lines.every((l) => l.entryKind === "variable")).toBe(true);
    expect(plan.lines.every((l) => l.recurrence == null)).toBe(true);
  });

  it("still smears groceries across the year", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Groceries",
          entryKind: "variable",
          planned: 0,
          actual: 80,
        }),
        row({
          month: 6,
          category: "Groceries",
          entryKind: "variable",
          planned: 0,
          actual: 90,
        }),
        row({
          month: 9,
          category: "Groceries",
          entryKind: "variable",
          planned: 0,
          actual: 85,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    expect(plan.lines.filter((l) => l.category === "Groceries")).toHaveLength(
      12,
    );
  });

  it("places a single insurance actual on the yearly grid when a contract hints", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 9,
          category: "Insurance",
          entryKind: "variable",
          planned: 0,
          actual: 480,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
        cadenceHints: [{ category: "Insurance", recurrence: "yearly" }],
      },
    );

    expect(plan.lines.map((l) => l.month)).toEqual([9]);
    expect(plan.lines[0]?.planned).toBe(480);
    expect(plan.stats.projectedLineCount).toBe(0);
  });

  it("uses a quarterly contract hint for a single late actual", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 9,
          category: "Insurance",
          entryKind: "variable",
          planned: 0,
          actual: 300,
        }),
      ],
      2027,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
        sourceYear: 2026,
        currentYear: 2026,
        currentMonth: 9,
        cadenceHints: [{ category: "Insurance", recurrence: "quarterly" }],
      },
    );

    expect(plan.lines.map((l) => l.month).sort((a, b) => a - b)).toEqual([
      3, 6, 9, 12,
    ]);
  });

  it("zeros leftover smeared months on replace for inferred quarterly", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Insurance",
          entryKind: "variable",
          planned: 300,
          actual: 300,
        }),
        row({
          month: 6,
          category: "Insurance",
          entryKind: "variable",
          planned: 300,
          actual: 300,
        }),
        row({
          id: "smear-apr",
          month: 4,
          category: "Insurance",
          entryKind: "variable",
          planned: 300,
          actual: 0,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        mergeMode: "replace",
        extrapolationMethod: "by_entry_kind",
      },
    );

    expect(
      plan.lines.filter((l) => l.source === "clear").map((l) => l.month),
    ).toEqual([4]);
    expect(plan.clearedLineCount).toBe(1);
  });

  it("aligns half-yearly from a late classified actual", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 8,
          category: "Insurance",
          entryKind: "fixed",
          recurrence: "half_yearly",
          planned: 0,
          actual: 900,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    expect(plan.lines.map((l) => l.month).sort((a, b) => a - b)).toEqual([
      2, 8,
    ]);
  });

  it("does not create plan lines from a contract hint with no matching actuals", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Groceries",
          entryKind: "variable",
          planned: 0,
          actual: 80,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
        cadenceHints: [{ category: "Insurance", recurrence: "yearly" }],
      },
    );

    expect(plan.lines.some((l) => l.category === "Insurance")).toBe(false);
  });

  it("still smears dense monthly actuals when a yearly contract hints", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [1, 2, 3, 4, 5, 6].map((month) =>
        row({
          month,
          category: "Subscriptions",
          entryKind: "variable",
          planned: 0,
          actual: 15,
        }),
      ),
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
        cadenceHints: [{ category: "Subscriptions", recurrence: "yearly" }],
      },
    );

    expect(
      plan.lines.filter((l) => l.category === "Subscriptions"),
    ).toHaveLength(12);
  });

  it("smears a single insurance actual under average even with a yearly hint", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 9,
          category: "Insurance",
          entryKind: "variable",
          planned: 0,
          actual: 480,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "average",
        cadenceHints: [{ category: "Insurance", recurrence: "yearly" }],
      },
    );

    expect(plan.lines.filter((l) => l.category === "Insurance")).toHaveLength(
      12,
    );
  });

  it("still smears transport across the year", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 3,
          category: "Transport",
          entryKind: "variable",
          planned: 0,
          actual: 70,
        }),
        row({
          month: 6,
          category: "Transport",
          entryKind: "variable",
          planned: 0,
          actual: 80,
        }),
        row({
          month: 9,
          category: "Transport",
          entryKind: "variable",
          planned: 0,
          actual: 75,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "by_entry_kind",
      },
    );

    expect(plan.lines.filter((l) => l.category === "Transport")).toHaveLength(
      12,
    );
  });

  it("projects the in-progress source month onto next year instead of copying a partial actual", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          year: 2026,
          month: 8,
          category: "Groceries",
          entryKind: "variable",
          planned: 0,
          actual: 400,
        }),
        row({
          year: 2026,
          month: 9,
          category: "Groceries",
          entryKind: "variable",
          planned: 0,
          actual: 80,
        }),
      ],
      2027,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "average",
        sourceYear: 2026,
        currentYear: 2026,
        currentMonth: 9,
        excludeCurrentMonth: true,
      },
    );

    const groceries = plan.lines.filter((l) => l.category === "Groceries");
    expect(groceries.find((l) => l.month === 8)?.source).toBe("actual");
    expect(groceries.find((l) => l.month === 8)?.planned).toBe(400);
    expect(groceries.find((l) => l.month === 9)?.source).toBe("projected");
    expect(groceries.find((l) => l.month === 9)?.planned).toBe(400);
  });
});

describe("computeBudgetDraftProjectedAmount", () => {
  it("averages variable samples and can exclude a month", () => {
    const avg = computeBudgetDraftProjectedAmount(
      [
        { month: 1, actual: 400 },
        { month: 2, actual: 500 },
        { month: 3, actual: 100 },
      ],
      "variable",
      "average",
      3,
    );
    expect(avg.amount).toBe(450);
    expect(avg.basisMonthCount).toBe(2);
  });

  it("uses last month for fixed lines under smart mode", () => {
    const last = computeBudgetDraftProjectedAmount(
      [
        { month: 1, actual: 900 },
        { month: 4, actual: 1200 },
      ],
      "fixed",
      "by_entry_kind",
    );
    expect(last.amount).toBe(1200);
  });
});

describe("summarizeBudgetDraftFromActualsTotals", () => {
  it("splits net totals by source", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [
        row({
          month: 1,
          category: "Groceries",
          planned: 0,
          actual: 400,
        }),
        row({
          month: 1,
          category: "Salary — Full-time",
          flow: "income",
          planned: 0,
          actual: 5000,
        }),
      ],
      2026,
      {
        ...BUDGET_DRAFT_DEFAULT_OPTIONS,
        scopeMode: "full_year",
        extrapolationMethod: "last_month",
      },
    );

    const totals = summarizeBudgetDraftFromActualsTotals(plan);
    expect(totals.netFromActuals).toBe(5000 - 400);
    expect(totals.netProjected).not.toBe(0);
    expect(totals.netTotal).toBe(totals.netFromActuals + totals.netProjected);
  });
});

describe("budgetDraftToolbarBadge", () => {
  it("returns a compact line count for full-year drafts", () => {
    const badge = budgetDraftToolbarBadge(
      [
        row({
          month: 1,
          category: "Groceries",
          planned: 0,
          actual: 400,
        }),
      ],
      2026,
    );
    expect(badge).toMatch(/\d+ lines/);
  });
});

describe("resolveBudgetDraftPlanned", () => {
  it("replaces or fills gaps", () => {
    expect(resolveBudgetDraftPlanned("replace", 100, 50)).toBe(100);
    expect(resolveBudgetDraftPlanned("fill_gaps", 100, 50)).toBeNull();
    expect(resolveBudgetDraftPlanned("fill_gaps", 100, 0)).toBe(100);
  });
});

describe("budget draft year helpers", () => {
  it("offers current and following year", () => {
    expect(budgetDraftYearOptions(2026)).toEqual([2026, 2027]);
    expect(resolveBudgetDraftTargetYear(2026, 2026)).toBe(2026);
    expect(resolveBudgetDraftTargetYear(2027, 2026)).toBe(2027);
    expect(resolveBudgetDraftTargetYear(2025, 2026)).toBe(2026);
    expect(resolveBudgetDraftSourceYear(2027, 2026)).toBe(2026);
    expect(resolveBudgetDraftSourceYear(2026, 2026)).toBe(2026);
  });

  it("counts planned months in a year", () => {
    expect(
      countBudgetPlannedInYear(
        [
          row({
            year: 2026,
            month: 1,
            category: "Rent",
            planned: 10,
            actual: 0,
          }),
          row({
            year: 2026,
            month: 2,
            category: "Rent",
            planned: 0,
            actual: 5,
          }),
          row({
            year: 2027,
            month: 1,
            category: "Rent",
            planned: 20,
            actual: 0,
          }),
        ],
        2026,
      ),
    ).toBe(1);
  });

  it("formats coverage with locale month names", () => {
    const plan = buildBudgetDraftFromActualsPlan(
      [row({ month: 1, category: "Rent", planned: 0, actual: 100 })],
      2026,
      { ...baseOptions, scopeMode: "actuals_only" },
    );
    expect(formatBudgetDraftFromActualsMonthCoverage(plan, 2026, "en-DE")).toBe(
      "Jan 2026",
    );
    expect(
      formatBudgetDraftFromActualsMonthCoverage(plan, 2026, "de-DE"),
    ).toMatch(/Jan/i);
  });
});
