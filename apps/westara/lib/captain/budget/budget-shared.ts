/** Client-safe budget types and utilities — no database imports. */

import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";

export type BudgetLineClassificationRef = {
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
};

import {
  BUDGET_RECURRENCE_INTERVAL,
  excludesFromBudgetTotals,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  budgetEntryActualForAggregation,
  collectBudgetRollupBuckets,
  isBudgetTransactionRollupEntry,
  sumBudgetPlannedAndActual,
} from "@/lib/captain/budget/budget-rollup-shared";
import { isBudgetStarterSkeletonEntry } from "@/lib/captain/budget/budget-starter-skeleton-shared";
import { formatMonthShort } from "@/lib/captain/core/formatters";

export type BudgetEntryRow = {
  id: string;
  year: number;
  month: number;
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  /** Billing cadence for recurring lines; null for one-time items. */
  recurrence: BudgetRecurrence | null;
  planned: number;
  actual: number;
  variance: number;
  notes: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  /** Book owner; All keeps two people's Groceries as separate lines. */
  userId?: string;
};

export type ForecastCellMeta = {
  entryId: string;
  planned: number;
  notes: string | null;
  anchorMonth: number;
  source: "direct" | "spread";
  updatedAt: string | null;
};

export type YearForecastLine = {
  key: string;
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
  byMonth: Record<number, number>;
  byMonthMeta: Record<number, ForecastCellMeta>;
  annualPlanned: number;
  /** Zero-plan starter rows — shown until the captain fills amounts or removes them. */
  starterSkeleton?: boolean;
  userId?: string;
};

export type YearForecastSlice = {
  fixed: YearForecastLine[];
  variable: YearForecastLine[];
  oneTime: YearForecastLine[];
  monthTotals: Record<number, number>;
  annualPlanned: number;
  fixedAnnual: number;
  variableAnnual: number;
  oneTimeAnnual: number;
};

export type YearForecastTable = {
  year: number;
  income: YearForecastSlice;
  expense: YearForecastSlice;
  netMonthTotals: Record<number, number>;
  netAnnual: number;
};

export type BudgetCategoryBreakdown = {
  id: string;
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
  planned: number;
  actual: number;
  variance: number;
  /** Share of month actual spend (0–100). */
  sharePct: number;
  /** Actual as % of planned; null when planned is zero. */
  spentPct: number | null;
  /** Notes from the underlying entry row (used to identify auto-rollup rows). */
  notes: string | null;
  /** Source month when this row is a single budget entry. Omitted on collapsed cards. */
  month?: number;
};

export type BudgetTrendPoint = {
  year: number;
  month: number;
  label: string;
  /** Expense planned total (positive in data; chart negates for display). */
  planned: number;
  /** Expense actual total (positive in data; chart negates for display). */
  actual: number;
  incomePlanned: number;
  incomeActual: number;
};

export type BudgetActivityRow = BudgetEntryRow & {
  periodLabel: string;
};

export type BudgetMonthTotals = {
  planned: number;
  actual: number;
  variance: number;
  spentPct: number | null;
  categoryCount: number;
};

export type BudgetMonthCashFlow = {
  incomePlanned: number;
  incomeActual: number;
  expensePlanned: number;
  expenseActual: number;
  netPlanned: number;
  netActual: number;
  netVariance: number;
  expenseSpentPct: number | null;
  categoryCount: number;
};

export type BudgetYearSummary = {
  year: number;
  planned: number;
  actual: number;
  variance: number;
  entryCount: number;
};

export function monthLabel(month: number, locale = "en") {
  return formatMonthShort(month, locale);
}

export function summarizeBudgetByYear(
  rows: BudgetEntryRow[],
): BudgetYearSummary[] {
  const byYear = new Map<number, BudgetYearSummary>();

  const rollupBuckets = collectBudgetRollupBuckets(rows);
  for (const row of rows) {
    if (excludesFromBudgetTotals(row)) continue;
    const existing = byYear.get(row.year) ?? {
      year: row.year,
      planned: 0,
      actual: 0,
      variance: 0,
      entryCount: 0,
    };
    const actual = budgetEntryActualForAggregation(row, rollupBuckets);
    existing.planned += row.planned;
    existing.actual += actual;
    existing.variance += actual - row.planned;
    existing.entryCount += 1;
    byYear.set(row.year, existing);
  }

  return Array.from(byYear.values()).sort((a, b) => b.year - a.year);
}

export function filterBudgetByYearMonth(
  rows: BudgetEntryRow[],
  year: number,
  month: number,
) {
  return rows.filter((r) => r.year === year && r.month === month);
}

/** All plan/actual rows for a calendar year (Actuals year-All view). */
export function filterBudgetByYear(rows: BudgetEntryRow[], year: number) {
  return rows.filter((r) => r.year === year);
}

export function spendProgressPct(
  actual: number,
  planned: number,
): number | null {
  if (planned <= 0) return null;
  return Math.min(200, (actual / planned) * 100);
}

export function summarizeMonthTotals(
  entries: BudgetEntryRow[],
): BudgetMonthTotals {
  const expenses = entries.filter(
    (row) => row.flow === "expense" && !excludesFromBudgetTotals(row),
  );
  const { planned, actual } = sumBudgetPlannedAndActual(expenses, "expense");
  return {
    planned,
    actual,
    variance: actual - planned,
    spentPct: spendProgressPct(actual, planned),
    categoryCount: expenses.length,
  };
}

export function summarizeMonthCashFlow(
  entries: BudgetEntryRow[],
): BudgetMonthCashFlow {
  const countable = entries.filter((row) => !excludesFromBudgetTotals(row));
  const income = sumBudgetPlannedAndActual(countable, "income");
  const expense = sumBudgetPlannedAndActual(countable, "expense");
  const incomePlanned = income.planned;
  const incomeActual = income.actual;
  const expensePlanned = expense.planned;
  const expenseActual = expense.actual;

  const netPlanned = incomePlanned - expensePlanned;
  const netActual = incomeActual - expenseActual;

  return {
    incomePlanned,
    incomeActual,
    expensePlanned,
    expenseActual,
    netPlanned,
    netActual,
    netVariance: netActual - netPlanned,
    expenseSpentPct: spendProgressPct(expenseActual, expensePlanned),
    categoryCount: countable.length,
  };
}

export function buildCategoryBreakdown(
  entries: BudgetEntryRow[],
): BudgetCategoryBreakdown[] {
  const countable = entries.filter((row) => {
    if (excludesFromBudgetTotals(row)) return false;
    // Hide pure zero ghost rollup markers (planned=0 && actual=0) from Ist/plan cards.
    // These can linger after moving/deleting last txs in a category. The DB row
    // is intentionally kept (for future txs), but we don't show empty cards.
    if (
      row.planned === 0 &&
      row.actual === 0 &&
      isBudgetTransactionRollupEntry({
        entryKind: row.entryKind,
        recurrence: row.recurrence,
        notes: row.notes,
      })
    ) {
      return false;
    }
    return true;
  });
  const rollupBuckets = collectBudgetRollupBuckets(countable);
  const effectiveActual = (row: BudgetEntryRow) =>
    budgetEntryActualForAggregation(row, rollupBuckets);

  const incomeActualTotal = countable
    .filter((row) => row.flow === "income")
    .reduce((sum, row) => sum + effectiveActual(row), 0);
  const expenseActualTotal = countable
    .filter((row) => row.flow === "expense")
    .reduce((sum, row) => sum + effectiveActual(row), 0);

  return [...countable]
    .sort(
      (a, b) =>
        a.flow.localeCompare(b.flow) ||
        effectiveActual(b) - effectiveActual(a) ||
        a.category.localeCompare(b.category),
    )
    .map((row) => {
      const actual = effectiveActual(row);
      return {
        id: row.id,
        category: row.category,
        flow: row.flow,
        entryKind: row.entryKind,
        recurrence: row.recurrence,
        planned: row.planned,
        actual,
        variance: actual - row.planned,
        sharePct:
          row.flow === "income"
            ? incomeActualTotal > 0
              ? Math.round((actual / incomeActualTotal) * 1000) / 10
              : 0
            : expenseActualTotal > 0
              ? Math.round((actual / expenseActualTotal) * 1000) / 10
              : 0,
        spentPct: spendProgressPct(actual, row.planned),
        notes: row.notes ?? null,
        month: row.month,
      };
    });
}

export function buildMonthlyTrend(
  rows: BudgetEntryRow[],
  year: number,
  locale = "en",
): BudgetTrendPoint[] {
  const byMonth = new Map<
    number,
    {
      planned: number;
      actual: number;
      incomePlanned: number;
      incomeActual: number;
    }
  >();

  const rollupBuckets = collectBudgetRollupBuckets(rows);
  for (const row of rows) {
    if (row.year !== year || excludesFromBudgetTotals(row)) continue;
    const bucket = byMonth.get(row.month) ?? {
      planned: 0,
      actual: 0,
      incomePlanned: 0,
      incomeActual: 0,
    };
    const actual = budgetEntryActualForAggregation(row, rollupBuckets);
    if (row.flow === "expense") {
      bucket.planned += row.planned;
      bucket.actual += actual;
    } else if (row.flow === "income") {
      bucket.incomePlanned += row.planned;
      bucket.incomeActual += actual;
    }
    byMonth.set(row.month, bucket);
  }

  return [...byMonth.entries()]
    .sort(([a], [b]) => a - b)
    .map(([month, totals]) => ({
      year,
      month,
      label: monthLabel(month, locale),
      planned: totals.planned,
      actual: totals.actual,
      incomePlanned: totals.incomePlanned,
      incomeActual: totals.incomeActual,
    }));
}

export function periodLabel(year: number, month: number, locale = "en") {
  return `${monthLabel(month, locale)} ${year}`;
}

/** Year-scoped Actuals / AI label (no month). */
export function yearPeriodLabel(year: number): string {
  return String(year);
}

function sortActivityRows(a: BudgetEntryRow, b: BudgetEntryRow) {
  const yearDelta = b.year - a.year;
  if (yearDelta !== 0) return yearDelta;
  const monthDelta = b.month - a.month;
  if (monthDelta !== 0) return monthDelta;
  const aUpdated = a.updatedAt ? Date.parse(a.updatedAt) : 0;
  const bUpdated = b.updatedAt ? Date.parse(b.updatedAt) : 0;
  if (bUpdated !== aUpdated) return bUpdated - aUpdated;
  return a.category.localeCompare(b.category);
}

function toActivityRows(rows: BudgetEntryRow[]): BudgetActivityRow[] {
  return rows.map((row) => ({
    ...row,
    periodLabel: periodLabel(row.year, row.month),
  }));
}

export function buildRecentActivity(
  rows: BudgetEntryRow[],
  limit = 12,
): BudgetActivityRow[] {
  return toActivityRows([...rows].sort(sortActivityRows).slice(0, limit));
}

/** All rows for one category across anchor year and the prior year, newest first. */
export function buildCategoryActivity(
  rows: BudgetEntryRow[],
  category: string,
  anchorYear: number,
): BudgetActivityRow[] {
  const years = new Set([anchorYear, anchorYear - 1]);
  return toActivityRows(
    [...rows]
      .filter((row) => row.category === category && years.has(row.year))
      .sort(sortActivityRows),
  );
}

export function listMonthsForYear(rows: BudgetEntryRow[], year: number) {
  return [
    ...new Set(rows.filter((r) => r.year === year).map((r) => r.month)),
  ].sort((a, b) => a - b);
}

function forecastCellMetaFromRow(
  row: BudgetEntryRow,
  month: number,
): ForecastCellMeta {
  const isSpread =
    row.entryKind === "fixed" && row.recurrence != null && month !== row.month;
  return {
    entryId: row.id,
    planned: row.planned,
    notes: row.notes,
    anchorMonth: row.month,
    source: isSpread ? "spread" : "direct",
    updatedAt: row.updatedAt ?? null,
  };
}

export function forecastLineKey(
  flow: BudgetFlow,
  category: string,
  entryKind: BudgetEntryKind,
  recurrence: BudgetRecurrence | null,
  userId?: string,
) {
  return `${userId ?? ""}:${flow}:${entryKind}:${recurrence ?? "once"}:${category}`;
}

export function forecastTableHasMultiplePeople(
  table: YearForecastTable,
): boolean {
  const ids = new Set<string>();
  for (const slice of [table.income, table.expense]) {
    for (const lines of [slice.fixed, slice.variable, slice.oneTime]) {
      for (const line of lines) {
        if (line.userId) ids.add(line.userId);
      }
    }
  }
  return ids.size > 1;
}

/** Spread a recurring planned amount across months in a calendar year. */
export function expandRecurrencePlanned(
  anchorMonth: number,
  recurrence: BudgetRecurrence,
  planned: number,
): Record<number, number> {
  if (recurrence === "monthly") {
    return { [anchorMonth]: planned };
  }

  const interval = BUDGET_RECURRENCE_INTERVAL[recurrence];
  const byMonth: Record<number, number> = {};
  for (let month = anchorMonth; month <= 12; month += interval) {
    byMonth[month] = (byMonth[month] ?? 0) + planned;
  }
  return byMonth;
}

function pickDirectForecastRow(
  current: BudgetEntryRow,
  incoming: BudgetEntryRow,
): BudgetEntryRow {
  const currentTs = current.updatedAt ? Date.parse(current.updatedAt) : 0;
  const incomingTs = incoming.updatedAt ? Date.parse(incoming.updatedAt) : 0;
  return incomingTs >= currentTs ? incoming : current;
}

/**
 * Direct cells win. Remaining cadence holes fill from the latest prior
 * anchor — never stack another row's spread on top.
 */
function foldForecastLineMonths(lineRows: BudgetEntryRow[]): {
  byMonth: Record<number, number>;
  byMonthMeta: Record<number, ForecastCellMeta>;
  annualPlanned: number;
  starterSkeleton: boolean;
} {
  const directs = new Map<number, BudgetEntryRow>();
  let starterSkeleton = false;

  for (const row of lineRows) {
    if (isBudgetStarterSkeletonEntry(row)) starterSkeleton = true;
    const current = directs.get(row.month);
    directs.set(row.month, current ? pickDirectForecastRow(current, row) : row);
  }

  const byMonth: Record<number, number> = {};
  const byMonthMeta: Record<number, ForecastCellMeta> = {};

  for (const [month, row] of directs) {
    byMonth[month] = row.planned;
    byMonthMeta[month] = forecastCellMetaFromRow(row, month);
  }

  const sample = lineRows[0];
  const recurrence = sample?.recurrence;
  if (sample?.entryKind === "fixed" && recurrence && recurrence !== "monthly") {
    const anchors = [...directs.values()]
      .filter((row) => row.planned !== 0 || isBudgetStarterSkeletonEntry(row))
      .sort((a, b) => b.month - a.month);

    for (let month = 1; month <= 12; month++) {
      if (directs.has(month)) continue;
      for (const anchor of anchors) {
        if (anchor.month > month) continue;
        const spread = expandRecurrencePlanned(
          anchor.month,
          recurrence,
          anchor.planned,
        );
        if (spread[month] == null) continue;
        byMonth[month] = spread[month];
        byMonthMeta[month] = forecastCellMetaFromRow(anchor, month);
        break;
      }
    }
  }

  const annualPlanned = Object.values(byMonth).reduce(
    (sum, amount) => sum + amount,
    0,
  );
  return { byMonth, byMonthMeta, annualPlanned, starterSkeleton };
}

function buildForecastSlice(
  rows: BudgetEntryRow[],
  year: number,
  flow: BudgetFlow,
): YearForecastSlice {
  const grouped = new Map<
    string,
    {
      key: string;
      category: string;
      flow: BudgetFlow;
      entryKind: BudgetEntryKind;
      recurrence: BudgetRecurrence | null;
      userId?: string;
      rows: BudgetEntryRow[];
    }
  >();

  for (const row of rows) {
    if (row.year !== year || row.flow !== flow) continue;
    const key = forecastLineKey(
      flow,
      row.category,
      row.entryKind,
      row.recurrence,
      row.userId,
    );
    const existing = grouped.get(key);
    if (existing) {
      existing.rows.push(row);
      continue;
    }
    grouped.set(key, {
      key,
      category: row.category,
      flow,
      entryKind: row.entryKind,
      recurrence: row.recurrence,
      userId: row.userId,
      rows: [row],
    });
  }

  const byLine = new Map<string, YearForecastLine>();
  for (const group of grouped.values()) {
    const folded = foldForecastLineMonths(group.rows);
    byLine.set(group.key, {
      key: group.key,
      category: group.category,
      flow: group.flow,
      entryKind: group.entryKind,
      recurrence: group.recurrence,
      userId: group.userId,
      byMonth: folded.byMonth,
      byMonthMeta: folded.byMonthMeta,
      annualPlanned: folded.annualPlanned,
      starterSkeleton: folded.starterSkeleton,
    });
  }

  // Catch-all categories ("Miscellaneous", "Other") should always appear
  // at the bottom of their respective section (fixed / variable / one_time).
  const CATCH_ALL_CATEGORIES = new Set(["Miscellaneous", "Other"]);
  const lines = [...byLine.values()]
    .filter((line) => line.annualPlanned > 0 || line.starterSkeleton)
    .sort((a, b) => {
      if (a.entryKind !== b.entryKind) {
        return a.entryKind.localeCompare(b.entryKind);
      }
      const aIsCatch = CATCH_ALL_CATEGORIES.has(a.category) ? 1 : 0;
      const bIsCatch = CATCH_ALL_CATEGORIES.has(b.category) ? 1 : 0;
      if (aIsCatch !== bIsCatch) return aIsCatch - bIsCatch;
      return a.category.localeCompare(b.category);
    });

  const fixed = lines.filter((line) => line.entryKind === "fixed");
  const variable = lines.filter((line) => line.entryKind === "variable");
  const oneTime = lines.filter((line) => line.entryKind === "one_time");
  const countableLines = lines.filter(
    (line) => !excludesFromBudgetTotals(line),
  );
  const countableFixed = fixed.filter(
    (line) => !excludesFromBudgetTotals(line),
  );
  const countableVariable = variable.filter(
    (line) => !excludesFromBudgetTotals(line),
  );
  const countableOneTime = oneTime.filter(
    (line) => !excludesFromBudgetTotals(line),
  );

  const monthTotals: Record<number, number> = {};
  for (let month = 1; month <= 12; month++) {
    monthTotals[month] = countableLines.reduce(
      (sum, line) => sum + (line.byMonth[month] ?? 0),
      0,
    );
  }

  return {
    fixed,
    variable,
    oneTime,
    monthTotals,
    annualPlanned: countableLines.reduce(
      (sum, line) => sum + line.annualPlanned,
      0,
    ),
    fixedAnnual: countableFixed.reduce(
      (sum, line) => sum + line.annualPlanned,
      0,
    ),
    variableAnnual: countableVariable.reduce(
      (sum, line) => sum + line.annualPlanned,
      0,
    ),
    oneTimeAnnual: countableOneTime.reduce(
      (sum, line) => sum + line.annualPlanned,
      0,
    ),
  };
}

/** Sort forecast lines for stable table display (catch-all categories last). */
export function sortYearForecastLines(
  lines: YearForecastLine[],
): YearForecastLine[] {
  const CATCH_ALL_CATEGORIES = new Set(["Miscellaneous", "Other"]);
  return [...lines].sort((a, b) => {
    if (a.entryKind !== b.entryKind) {
      return a.entryKind.localeCompare(b.entryKind);
    }
    const aIsCatch = CATCH_ALL_CATEGORIES.has(a.category) ? 1 : 0;
    const bIsCatch = CATCH_ALL_CATEGORIES.has(b.category) ? 1 : 0;
    if (aIsCatch !== bIsCatch) return aIsCatch - bIsCatch;
    return a.category.localeCompare(b.category);
  });
}

/**
 * Income plan lines from imported actuals live on rollup markers (entryKind=variable).
 * Merge fixed + variable for forecast display so build-plan and manual saves are visible.
 */
export function incomeForecastDisplayLines(
  slice: YearForecastSlice,
): YearForecastLine[] {
  return sortYearForecastLines([...slice.fixed, ...slice.variable]);
}

export function buildYearForecastTable(
  rows: BudgetEntryRow[],
  year: number,
): YearForecastTable {
  const income = buildForecastSlice(rows, year, "income");
  const expense = buildForecastSlice(rows, year, "expense");

  const netMonthTotals: Record<number, number> = {};
  for (let month = 1; month <= 12; month++) {
    netMonthTotals[month] =
      (income.monthTotals[month] ?? 0) - (expense.monthTotals[month] ?? 0);
  }

  return {
    year,
    income,
    expense,
    netMonthTotals,
    netAnnual: income.annualPlanned - expense.annualPlanned,
  };
}

export function filterBudgetByFlow(rows: BudgetEntryRow[], flow: BudgetFlow) {
  return rows.filter((row) => row.flow === flow);
}

export function filterBudgetByKind(
  rows: BudgetEntryRow[],
  entryKind: BudgetEntryKind,
) {
  return rows.filter((row) => row.entryKind === entryKind);
}

/** Detects if the same category+flow in a year already uses >1 (kind,rec) combination. */
export function hasMultipleClassificationsForCategory(
  rows: BudgetEntryRow[],
  year: number,
  category: string,
  flow: BudgetFlow,
): boolean {
  const keys = new Set(
    rows
      .filter(
        (r) => r.year === year && r.category === category && r.flow === flow,
      )
      .map((r) => `${r.entryKind}:${r.recurrence ?? ""}`),
  );
  return keys.size > 1;
}
