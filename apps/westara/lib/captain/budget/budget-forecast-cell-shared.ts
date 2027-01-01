/** Client-safe forecast cell helpers — tooltips, resolve, selection. */

import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import { normalizeBudgetDraftNotesDisplay } from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import type { BudgetForecastCellCopy } from "@/lib/captain/budget/budget-forecast-cell-copy-shared";
import type {
  BudgetEntryRow,
  ForecastCellMeta,
  YearForecastLine,
} from "@/lib/captain/budget/budget-shared";
import { expandRecurrencePlanned } from "@/lib/captain/budget/budget-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export type ForecastLineRef = Pick<
  YearForecastLine,
  "key" | "category" | "flow" | "entryKind" | "recurrence" | "userId"
>;

export type ForecastActiveCell = {
  lineKey: string;
  month: number;
};

export type ForecastAmountTooltipModel = {
  period: string;
  /** Canonical DB category (for glyphs). */
  categoryKey: string;
  /** Localized display name. */
  category: string;
  flow: BudgetFlow;
  amountLabel: string | null;
  amount: number | null;
  spreadFrom: string | null;
  notes: string | null;
  updatedLabel: string | null;
  emptyMessage: string | null;
  /** True when the dash is a skipped billing month (quarterly / yearly). */
  scheduleSkip: boolean;
  action: string;
};

/** Hover panel only when the grid cannot show the fact (notes, spread, skip). */
export function forecastAmountTooltipHasExtra(
  model: ForecastAmountTooltipModel,
): boolean {
  return Boolean(model.notes || model.spreadFrom || model.scheduleSkip);
}

export type ForecastCategoryTooltipModel = {
  /** Canonical DB category (for glyphs). */
  categoryKey: string;
  /** Localized display name. */
  category: string;
  flow: BudgetFlow;
  schedule: string;
  hint: string | null;
  action: string | null;
};

export type ForecastNetTooltipModel = {
  period: string;
  income: number;
  expense: number;
  net: number;
};

/** @deprecated Use ForecastAmountTooltipModel — kept for gradual migration */
export type ForecastCellTooltip = {
  title: string;
  lines: string[];
  action: string;
};

export function forecastLineMatchesRow(
  line: ForecastLineRef,
  row: BudgetEntryRow,
  year: number,
): boolean {
  return (
    row.year === year &&
    row.flow === line.flow &&
    row.category === line.category &&
    row.entryKind === line.entryKind &&
    row.recurrence === line.recurrence &&
    (row.userId ?? "") === (line.userId ?? "")
  );
}

export function rowSpreadIncludesMonth(
  row: BudgetEntryRow,
  month: number,
): boolean {
  if (row.entryKind !== "fixed" || !row.recurrence) {
    return row.month === month;
  }
  const spread = expandRecurrencePlanned(
    row.month,
    row.recurrence,
    row.planned,
  );
  return spread[month] != null;
}

/** Resolve the DB row to edit for a forecast grid cell. */
export function resolveForecastCellEntry(
  rows: BudgetEntryRow[],
  year: number,
  line: ForecastLineRef,
  month: number,
): BudgetEntryRow | null {
  // Match only this line's classification — never a twin kind for the same category
  // (e.g. Capital Returns fixed vs variable).
  const lineRows = rows.filter((row) =>
    forecastLineMatchesRow(line, row, year),
  );

  const direct = lineRows.find((row) => row.month === month);
  if (direct) return direct;

  if (line.entryKind === "fixed" && line.recurrence) {
    const spreadMatch = lineRows.find((row) =>
      rowSpreadIncludesMonth(row, month),
    );
    if (spreadMatch) return spreadMatch;
  }

  return null;
}

export function latestMonthWithAmount(line: YearForecastLine): number | null {
  for (let month = 12; month >= 1; month -= 1) {
    if ((line.byMonth[month] ?? 0) > 0) return month;
  }
  return null;
}

export function earliestMonthWithAmount(line: YearForecastLine): number | null {
  for (let month = 1; month <= 12; month += 1) {
    if ((line.byMonth[month] ?? 0) > 0) return month;
  }
  return null;
}

export function forecastCellHasNotes(
  meta: ForecastCellMeta | undefined,
): boolean {
  return Boolean(normalizeBudgetDraftNotesDisplay(meta?.notes));
}

export function formatForecastAmount(
  value: number,
  currency: string = DEFAULT_PORTFOLIO_BASE,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
): string {
  return formatMoney(value, currency, false, formatLocale);
}

export function buildForecastAmountTooltip(args: {
  year: number;
  month: number;
  line: ForecastLineRef;
  amount: number;
  meta?: ForecastCellMeta;
  copy: BudgetForecastCellCopy;
}): ForecastAmountTooltipModel {
  const { year, month, line, amount, meta, copy } = args;
  const period = copy.periodLabel(year, month);
  const updated = copy.formatUpdatedAt(meta?.updatedAt);
  const notes = normalizeBudgetDraftNotesDisplay(meta?.notes);

  if (amount > 0) {
    return {
      period,
      categoryKey: line.category,
      category: copy.categoryLabel(line.category),
      flow: line.flow,
      amountLabel: copy.amountLabel(line.flow),
      amount,
      spreadFrom:
        meta?.source === "spread" && meta.anchorMonth != null
          ? copy.spreadAnchor(copy.monthShort(meta.anchorMonth))
          : null,
      notes,
      updatedLabel: updated,
      emptyMessage: null,
      scheduleSkip: false,
      action: copy.clickToEdit,
    };
  }

  if (line.entryKind === "fixed" && line.recurrence) {
    const emptyBecauseSchedule = lineRowsWouldSkipMonth(
      line.entryKind,
      line.recurrence,
      month,
    );
    if (emptyBecauseSchedule) {
      return {
        period,
        categoryKey: line.category,
        category: copy.categoryLabel(line.category),
        flow: line.flow,
        amountLabel: null,
        amount: null,
        spreadFrom: null,
        notes: null,
        updatedLabel: null,
        emptyMessage: copy.noChargeThisMonth(
          copy.recurrenceLabel(line.recurrence),
        ),
        scheduleSkip: true,
        action: copy.clickToAddForMonth,
      };
    }
  }

  return {
    period,
    categoryKey: line.category,
    category: copy.categoryLabel(line.category),
    flow: line.flow,
    amountLabel: null,
    amount: null,
    spreadFrom: null,
    notes: null,
    updatedLabel: null,
    emptyMessage: copy.nothingPlannedForMonth,
    scheduleSkip: false,
    action: copy.clickToAdd,
  };
}

/** @deprecated Use buildForecastAmountTooltip */
export function buildForecastCellTooltip(args: {
  year: number;
  month: number;
  line: ForecastLineRef;
  amount: number;
  meta?: ForecastCellMeta;
  copy: BudgetForecastCellCopy;
}): ForecastCellTooltip {
  const model = buildForecastAmountTooltip(args);
  const lines = [
    model.amountLabel && model.amount != null
      ? `${model.amountLabel} · ${formatForecastAmount(model.amount)}`
      : null,
    model.spreadFrom ? `Spread from ${model.spreadFrom}` : null,
    model.notes,
    model.updatedLabel,
    model.emptyMessage,
  ].filter((row): row is string => Boolean(row));

  return {
    title: model.period,
    lines,
    action: model.action,
  };
}

function lineRowsWouldSkipMonth(
  entryKind: BudgetEntryKind,
  recurrence: BudgetRecurrence,
  month: number,
): boolean {
  if (entryKind !== "fixed" || recurrence === "monthly") return false;
  const sample = expandRecurrencePlanned(1, recurrence, 1);
  return sample[month] == null;
}

export function buildNetSurplusTooltip(args: {
  year: number;
  month: number;
  income: number;
  expense: number;
  net: number;
  copy: BudgetForecastCellCopy;
}): ForecastNetTooltipModel {
  const { year, month, income, expense, net, copy } = args;
  return {
    period: copy.periodLabel(year, month),
    income,
    expense,
    net,
  };
}

export function buildCategoryTooltip(
  line: ForecastLineRef,
  copy: BudgetForecastCellCopy,
  options?: { includeAction?: boolean },
): ForecastCategoryTooltipModel {
  const schedule =
    line.entryKind === "fixed" && line.recurrence
      ? copy.recurrenceLabel(line.recurrence)
      : copy.entryKindLabel(line.entryKind, line.flow);

  return {
    categoryKey: line.category,
    category: copy.categoryLabel(line.category),
    flow: line.flow,
    schedule,
    hint: copy.categoryHint(line.category) ?? null,
    action: options?.includeAction ? copy.clickToEditLine : null,
  };
}
