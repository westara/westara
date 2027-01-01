/** Client-safe budget Actuals PDF — pure summary builders (no jspdf). */

import type {
  BudgetEntryKind,
  BudgetFlow,
} from "@/lib/captain/budget/budget-categories-shared";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetCategoryBreakdown,
  type BudgetEntryRow,
  type BudgetMonthCashFlow,
  buildCategoryBreakdown,
  filterBudgetByYear,
  filterBudgetByYearMonth,
  summarizeMonthCashFlow,
} from "@/lib/captain/budget/budget-shared";
import {
  SAVINGS_BUDGET_CATEGORY,
  type SavingsActualParts,
} from "@/lib/captain/budget/savings-shared";

export const BUDGET_ACTUALS_PDF_MAX_ROWS = 40;
export const BUDGET_ACTUALS_PDF_TOP = 6;

export type BudgetActualsPdfPeriod = {
  year: number;
  /** null = full year (Actuals year-All). */
  month: number | null;
};

export type BudgetActualsPdfCategoryRow = {
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  planned: number;
  actual: number;
  variance: number;
  sharePct: number;
};

export type BudgetActualsReportPdfSummary = {
  year: number;
  month: number | null;
  incomePlanned: number;
  incomeActual: number;
  expensePlanned: number;
  expenseActual: number;
  netPlanned: number;
  netActual: number;
  expenseSpentPct: number | null;
  categoryCount: number;
  hasActuals: boolean;
};

function periodRows(
  rows: BudgetEntryRow[],
  period: BudgetActualsPdfPeriod,
): BudgetEntryRow[] {
  if (period.month == null) {
    return filterBudgetByYear(rows, period.year);
  }
  return filterBudgetByYearMonth(rows, period.year, period.month);
}

/** True when the period has planned or actual countable rows. */
export function hasBudgetActualsPdfSignal(
  rows: BudgetEntryRow[],
  period: BudgetActualsPdfPeriod,
): boolean {
  const scoped = periodRows(rows, period).filter(
    (row) => !excludesFromBudgetTotals(row),
  );
  if (scoped.length === 0) return false;
  return scoped.some((row) => row.planned > 0 || row.actual > 0);
}

export function summarizeBudgetActualsForPdf(
  rows: BudgetEntryRow[],
  period: BudgetActualsPdfPeriod,
): BudgetActualsReportPdfSummary {
  const scoped = periodRows(rows, period);
  const cash: BudgetMonthCashFlow = summarizeMonthCashFlow(scoped);
  return {
    year: period.year,
    month: period.month,
    incomePlanned: cash.incomePlanned,
    incomeActual: cash.incomeActual,
    expensePlanned: cash.expensePlanned,
    expenseActual: cash.expenseActual,
    netPlanned: cash.netPlanned,
    netActual: cash.netActual,
    expenseSpentPct: cash.expenseSpentPct,
    categoryCount: cash.categoryCount,
    hasActuals: cash.incomeActual > 0 || cash.expenseActual > 0,
  };
}

/** One category can appear per direction and kind; this tells them apart. */
export function actualsRowKey(
  row: Pick<BudgetActualsPdfCategoryRow, "category" | "flow" | "entryKind">,
): string {
  return `${row.flow}|${row.entryKind}|${row.category.trim()}`;
}

/** The year view holds one entry per month: add them up to one line each. */
function mergeMonths(
  rows: BudgetActualsPdfCategoryRow[],
): BudgetActualsPdfCategoryRow[] {
  const cents = (value: number) => Math.round(value * 100) / 100;
  const merged = new Map<string, BudgetActualsPdfCategoryRow>();
  const totals = new Map<BudgetFlow, number>();
  for (const row of rows) {
    const key = actualsRowKey(row);
    const sum = merged.get(key) ?? { ...row, planned: 0, actual: 0 };
    sum.planned = cents(sum.planned + row.planned);
    sum.actual = cents(sum.actual + row.actual);
    sum.variance = cents(sum.actual - sum.planned);
    merged.set(key, sum);
    totals.set(row.flow, (totals.get(row.flow) ?? 0) + row.actual);
  }
  return [...merged.values()].map((row) => {
    const total = totals.get(row.flow) ?? 0;
    return { ...row, sharePct: total > 0 ? (row.actual / total) * 100 : 0 };
  });
}

function paintSavingsCategoryLine(
  rows: BudgetActualsPdfCategoryRow[],
  parts: SavingsActualParts | null | undefined,
): BudgetActualsPdfCategoryRow[] {
  if (!parts) return rows;
  let painted = false;
  return rows.map((row) => {
    if (
      painted ||
      row.flow !== "expense" ||
      row.category.trim() !== SAVINGS_BUDGET_CATEGORY
    ) {
      return row;
    }
    painted = true;
    const actual = parts.actual;
    return {
      ...row,
      actual,
      variance: Math.round((actual - row.planned) * 100) / 100,
    };
  });
}

export function rankBudgetActualsCategoriesForPdf(
  rows: BudgetEntryRow[],
  period: BudgetActualsPdfPeriod,
  max = BUDGET_ACTUALS_PDF_MAX_ROWS,
  savingsParts?: SavingsActualParts | null,
): {
  rows: BudgetActualsPdfCategoryRow[];
  truncated: boolean;
  total: number;
} {
  const breakdown: BudgetCategoryBreakdown[] = buildCategoryBreakdown(
    periodRows(rows, period),
  );
  const ranked: BudgetActualsPdfCategoryRow[] = [];
  for (const row of breakdown) {
    if (row.planned <= 0 && row.actual <= 0) continue;
    ranked.push({
      category: row.category,
      flow: row.flow,
      entryKind: row.entryKind,
      planned: row.planned,
      actual: row.actual,
      variance: row.variance,
      sharePct: row.sharePct,
    });
  }
  const painted = paintSavingsCategoryLine(
    period.month == null ? mergeMonths(ranked) : ranked,
    savingsParts,
  );
  painted.sort(
    (a, b) =>
      Math.abs(b.actual) - Math.abs(a.actual) ||
      Math.abs(b.planned) - Math.abs(a.planned) ||
      a.category.localeCompare(b.category),
  );

  return {
    rows: painted.slice(0, max),
    truncated: painted.length > max,
    total: painted.length,
  };
}

export function topBudgetActualsExpensesForPdf(
  rows: BudgetEntryRow[],
  period: BudgetActualsPdfPeriod,
  max = BUDGET_ACTUALS_PDF_TOP,
  savingsParts?: SavingsActualParts | null,
): BudgetActualsPdfCategoryRow[] {
  return rankBudgetActualsCategoriesForPdf(rows, period, max * 4, savingsParts)
    .rows.filter((row) => row.flow === "expense" && row.actual > 0)
    .slice(0, max);
}

export function budgetActualsReportPdfFilename(
  period: BudgetActualsPdfPeriod,
  generatedAt: Date,
): string {
  const dateStem = generatedAt.toISOString().slice(0, 10);
  if (period.month == null) {
    return `budget-actuals-${period.year}-${dateStem}.pdf`;
  }
  const mm = String(period.month).padStart(2, "0");
  return `budget-actuals-${period.year}-${mm}-${dateStem}.pdf`;
}
