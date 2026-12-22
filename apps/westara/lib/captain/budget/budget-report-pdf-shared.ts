/** Client-safe budget year-plan PDF — pure summary builders (no jspdf). */

import type {
  BudgetEntryKind,
  BudgetFlow,
} from "@/lib/captain/budget/budget-categories-shared";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import { sumBudgetPlannedAndActual } from "@/lib/captain/budget/budget-rollup-shared";
import {
  type BudgetEntryRow,
  buildYearForecastTable,
  filterBudgetByYear,
  type YearForecastLine,
  type YearForecastTable,
} from "@/lib/captain/budget/budget-shared";

export const BUDGET_PDF_MAX_LINES = 48;
export const BUDGET_PDF_TOP_CATEGORIES = 6;

export type BudgetPdfLine = {
  key: string;
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  annualPlanned: number;
};

export type BudgetPdfMonthPoint = {
  month: number;
  income: number;
  expense: number;
  net: number;
};

export type BudgetReportPdfSummary = {
  year: number;
  incomePlanned: number;
  expensePlanned: number;
  netPlanned: number;
  lineCount: number;
  monthsWithPlan: number;
  fixedExpense: number;
  variableExpense: number;
  oneTimeExpense: number;
  incomeActual: number;
  expenseActual: number;
  netActual: number;
  hasActuals: boolean;
};

/** One forecast build for all PDF rollups (avoid rebuilds per section). */
export type BudgetPdfYearContext = {
  year: number;
  forecast: YearForecastTable;
  lines: YearForecastLine[];
};

export function buildBudgetPdfYearContext(
  rows: BudgetEntryRow[],
  year: number,
): BudgetPdfYearContext {
  const forecast = buildYearForecastTable(rows, year);
  return {
    year,
    forecast,
    lines: collectForecastLines(forecast),
  };
}

function collectForecastLines(forecast: YearForecastTable): YearForecastLine[] {
  const out: YearForecastLine[] = [];
  const buckets = [
    forecast.income.fixed,
    forecast.income.variable,
    forecast.income.oneTime,
    forecast.expense.fixed,
    forecast.expense.variable,
    forecast.expense.oneTime,
  ];
  for (const bucket of buckets) {
    for (const line of bucket) {
      if (!excludesFromBudgetTotals(line) && line.annualPlanned > 0) {
        out.push(line);
      }
    }
  }
  return out;
}

function toPdfLine(line: YearForecastLine): BudgetPdfLine {
  return {
    key: line.key,
    category: line.category,
    flow: line.flow,
    entryKind: line.entryKind,
    annualPlanned: line.annualPlanned,
  };
}

/** True when the year has at least one planned euro on a countable line. */
export function hasBudgetPlanPdfSignal(
  rows: BudgetEntryRow[],
  year: number,
): boolean {
  return buildBudgetPdfYearContext(rows, year).lines.length > 0;
}

export function summarizeBudgetYearForPdf(
  rows: BudgetEntryRow[],
  year: number,
  ctx: BudgetPdfYearContext = buildBudgetPdfYearContext(rows, year),
): BudgetReportPdfSummary {
  const { forecast, lines } = ctx;

  let monthsWithPlan = 0;
  for (let month = 1; month <= 12; month++) {
    const income = forecast.income.monthTotals[month] ?? 0;
    const expense = forecast.expense.monthTotals[month] ?? 0;
    if (income > 0 || expense > 0) monthsWithPlan += 1;
  }

  const yearRows = filterBudgetByYear(rows, year).filter(
    (row) => !excludesFromBudgetTotals(row),
  );
  const incomeActuals = sumBudgetPlannedAndActual(yearRows, "income");
  const expenseActuals = sumBudgetPlannedAndActual(yearRows, "expense");
  const incomeActual = incomeActuals.actual;
  const expenseActual = expenseActuals.actual;
  const hasActuals = incomeActual > 0 || expenseActual > 0;

  return {
    year,
    incomePlanned: forecast.income.annualPlanned,
    expensePlanned: forecast.expense.annualPlanned,
    netPlanned: forecast.netAnnual,
    lineCount: lines.length,
    monthsWithPlan,
    fixedExpense: forecast.expense.fixedAnnual,
    variableExpense: forecast.expense.variableAnnual,
    oneTimeExpense: forecast.expense.oneTimeAnnual,
    incomeActual,
    expenseActual,
    netActual: incomeActual - expenseActual,
    hasActuals,
  };
}

export function buildBudgetPdfMonthlyPoints(
  rows: BudgetEntryRow[],
  year: number,
  ctx: BudgetPdfYearContext = buildBudgetPdfYearContext(rows, year),
): BudgetPdfMonthPoint[] {
  const { forecast } = ctx;
  const points: BudgetPdfMonthPoint[] = [];
  for (let month = 1; month <= 12; month++) {
    const income = forecast.income.monthTotals[month] ?? 0;
    const expense = forecast.expense.monthTotals[month] ?? 0;
    points.push({
      month,
      income,
      expense,
      net: income - expense,
    });
  }
  return points;
}

/** Largest annual plan first for print tables. */
export function rankBudgetLinesForPdf(
  rows: BudgetEntryRow[],
  year: number,
  max = BUDGET_PDF_MAX_LINES,
  ctx: BudgetPdfYearContext = buildBudgetPdfYearContext(rows, year),
): { lines: BudgetPdfLine[]; truncated: boolean; total: number } {
  const ranked: BudgetPdfLine[] = [];
  for (const line of ctx.lines) {
    ranked.push(toPdfLine(line));
  }
  ranked.sort((a, b) => b.annualPlanned - a.annualPlanned);

  return {
    lines: ranked.slice(0, max),
    truncated: ranked.length > max,
    total: ranked.length,
  };
}

/** Top expense categories by annual planned (for rank bars). */
export function topExpenseCategoriesForPdf(
  rows: BudgetEntryRow[],
  year: number,
  max = BUDGET_PDF_TOP_CATEGORIES,
  ctx: BudgetPdfYearContext = buildBudgetPdfYearContext(rows, year),
): BudgetPdfLine[] {
  const { forecast } = ctx;
  const ranked: BudgetPdfLine[] = [];
  const buckets = [
    forecast.expense.fixed,
    forecast.expense.variable,
    forecast.expense.oneTime,
  ];
  for (const bucket of buckets) {
    for (const line of bucket) {
      if (!excludesFromBudgetTotals(line) && line.annualPlanned > 0) {
        ranked.push(toPdfLine(line));
      }
    }
  }
  ranked.sort((a, b) => b.annualPlanned - a.annualPlanned);
  return ranked.slice(0, max);
}

export function budgetReportPdfFilename(
  year: number,
  generatedAt: Date,
): string {
  const dateStem = generatedAt.toISOString().slice(0, 10);
  return `budget-plan-${year}-${dateStem}.pdf`;
}
