/** Client-safe Bridge monthly recap — gentle household + portfolio pulse. */

import {
  buildCategoryGravityFromBudgetRows,
  type CfoPackCategoryGravity,
} from "@/lib/captain/ai/cfo-pack-shared";
import {
  type BridgeCashflowDailyPair,
  EMPTY_BRIDGE_CASHFLOW_DAILY_PAIR,
} from "@/lib/captain/bridge/bridge-cashflow-daily-shared";
import {
  type BridgeCashflowTrendPoint,
  type BridgeCashflowYtdSnapshot,
  sliceBridgeCashflowTrendPoints,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";
import type { BridgeCategoryPlanRow } from "@/lib/captain/bridge/bridge-category-plan-shared";
import { BRIDGE_DAY_DRIVERS_LIMIT } from "@/lib/captain/bridge/bridge-shared";
import type { FamilyWealthTrendDirection } from "@/lib/captain/bridge/family-wealth-shared";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import { monthLabel } from "@/lib/captain/budget/budget-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import {
  EN_FAMILY_WEALTH_COPY_EXPORT,
  formatFamilyWealthMessage,
} from "@/lib/captain/core/family-wealth-copy-shared";
import { formatMoney, formatSignedPct } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export type BridgeMonthlyRecapHighlight = {
  id: string;
  label: string;
  value: string;
};

/** Prior calendar month cashflow — fuels Bridge cashflow This · Last toggle. */
export type BridgeMonthlyRecapPreviousPeriod = {
  year: number;
  month: number;
  monthLabel: string;
  incomePlanned: number | null;
  incomeActual: number | null;
  expensePlanned: number | null;
  expenseActual: number | null;
  netActual: number | null;
  topExpenseCategory: string | null;
  topExpenseActual: number | null;
  /** Actuals-parity Top spend mix for the Last-month cashflow tile. */
  spendGravity: CfoPackCategoryGravity[];
  /** Each spending category against its plan (Haushalt „Kategorien“). */
  categoryPlan?: BridgeCategoryPlanRow[];
};

export type BridgeMonthlyRecapSnapshot = {
  periodKey: string;
  year: number;
  month: number;
  monthLabel: string;
  /** IANA zone used for “current month” identity (profile; default Europe/Berlin). */
  timeZone: string;
  hasHousehold: boolean;
  hasPortfolio: boolean;
  incomePlanned: number | null;
  incomeActual: number | null;
  expensePlanned: number | null;
  expenseActual: number | null;
  netActual: number | null;
  /**
   * Prior month totals when household has any signal (actuals or plan).
   * Null when not computed / empty early exit.
   */
  previousPeriod: BridgeMonthlyRecapPreviousPeriod | null;
  /**
   * Prior month net through today's day-of-month (open current month whisper).
   * Null when thin / closed / no bookings in that window.
   */
  priorSameDayNet: number | null;
  topExpenseCategory: string | null;
  topExpenseActual: number | null;
  /** Highest actual expense categories this month (Ask recap breakdown). */
  topSpendCategories: { category: string; actual: number }[];
  /**
   * Actuals-parity Top spend mix (budget rollup, transfers excluded).
   * Übersicht cashflow tile uses this — not the 90d CFO-pack gravity.
   */
  spendGravity: CfoPackCategoryGravity[];
  /** Each spending category against its plan (Haushalt „Kategorien“). */
  categoryPlan?: BridgeCategoryPlanRow[];
  /**
   * Top-Ausgabe mix for the chart chips that are longer than one month.
   * Monat keeps `spendGravity` (and Last month’s own mix).
   */
  spendGravityWindows: BridgeCashflowSpendWindows;
  totalAum: number | null;
  dayChangePct: number | null;
  trendPct: number | null;
  trendDirection: FamilyWealthTrendDirection | null;
  highlights: BridgeMonthlyRecapHighlight[];
  encouragementLine: string;
  /** Subtle month-over-month comparison — only when encouraging and data is sufficient. */
  monthOverMonthChip: string | null;
  /** Savings vs last month in EUR when the chip is amount-backed; otherwise null. */
  monthOverMonthAmount: number | null;
  /**
   * Last N months of net cashflow for Bridge spark (empty when thin).
   * Built server-side from the same budget rows as recap totals.
   */
  cashflowTrend: BridgeCashflowTrendPoint[];
  /**
   * Daily spend for the Monat chart chip (This, and Last when loaded).
   * A null series means that month has no spend days to plot.
   */
  cashflowDaily: BridgeCashflowDailyPair;
  /** Year-to-date income/spend/net through current month; null when thin. */
  cashflowYtd: BridgeCashflowYtdSnapshot | null;
  /** Quiet day-change symbols from existing Bridge day drivers. */
  dayDriverSymbols: string[] | null;
};

/** Category mix for the 6-month and calendar-year chart chips. */
export type BridgeCashflowSpendWindows = {
  sixMonth: CfoPackCategoryGravity[];
  year: CfoPackCategoryGravity[];
};

export const EMPTY_BRIDGE_CASHFLOW_SPEND_WINDOWS: BridgeCashflowSpendWindows = {
  sixMonth: [],
  year: [],
};

type SpendWindowRow = {
  year: number;
  month: number;
  category: string;
  flow: string;
  actual: number;
  planned?: number;
};

/** Same months the saldo chart draws, summed by category. */
export function buildBridgeCashflowSpendWindows(
  rows: readonly SpendWindowRow[],
  points: readonly BridgeCashflowTrendPoint[],
): BridgeCashflowSpendWindows {
  const forWindow = (windowId: "6m" | "year") => {
    const periods = new Set(
      sliceBridgeCashflowTrendPoints(points, windowId).map(
        (point) => `${point.year}-${point.month}`,
      ),
    );
    return buildCategoryGravityFromBudgetRows(
      rows.filter((row) => periods.has(`${row.year}-${row.month}`)),
      "expense",
    );
  };
  return { sixMonth: forWindow("6m"), year: forWindow("year") };
}

export type MonthOverMonthBudgetRow = {
  category: string;
  flow: string;
  actual: number;
  planned: number;
};

/** Minimum cleared expense in a month before MoM comparison is meaningful. */
export const MONTH_OVER_MONTH_MIN_MONTH_EXPENSE_EUR = 100;

/** Minimum absolute savings vs last month to surface the chip. */
export const MONTH_OVER_MONTH_MIN_SAVINGS_EUR = 50;

/** Minimum relative savings (share of prior-month spend) to surface the chip. */
export const MONTH_OVER_MONTH_MIN_SAVINGS_RATIO = 0.05;

/** Prior month must have been at least this far over plan to count as a turnaround. */
export const MONTH_OVER_MONTH_MIN_PLAN_OVERSPEND_RATIO = 0.05;

export function previousBudgetPeriod(
  year: number,
  month: number,
): { year: number; month: number } {
  if (month <= 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

function summarizeMonthExpenseTotals(rows: MonthOverMonthBudgetRow[]): {
  expenseActual: number;
  expensePlanned: number;
} {
  let expenseActual = 0;
  let expensePlanned = 0;
  for (const row of rows) {
    if (row.flow !== "expense" || excludesFromBudgetTotals(row)) continue;
    expenseActual += row.actual;
    expensePlanned += row.planned;
  }
  return { expenseActual, expensePlanned };
}

function monthHasSufficientExpenseData(expenseActual: number): boolean {
  return expenseActual >= MONTH_OVER_MONTH_MIN_MONTH_EXPENSE_EUR;
}

function savingsMeetsThreshold(
  savings: number,
  previousExpense: number,
): boolean {
  if (savings < MONTH_OVER_MONTH_MIN_SAVINGS_EUR) return false;
  if (previousExpense <= 0) return false;
  return savings / previousExpense >= MONTH_OVER_MONTH_MIN_SAVINGS_RATIO;
}

export type MonthOverMonthChipParts = {
  chip: string;
  amount: number | null;
};

/**
 * One-line encouraging month-over-month chip for the Bridge recap card.
 * Returns null when data is thin, spend rose, or the story would feel negative.
 */
export function buildMonthOverMonthChipParts(
  currentMonthRows: MonthOverMonthBudgetRow[],
  previousMonthRows: MonthOverMonthBudgetRow[],
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  formatLocale?: string,
  currency = DEFAULT_PORTFOLIO_BASE,
): MonthOverMonthChipParts | null {
  const current = summarizeMonthExpenseTotals(currentMonthRows);
  const previous = summarizeMonthExpenseTotals(previousMonthRows);

  if (
    !monthHasSufficientExpenseData(current.expenseActual) ||
    !monthHasSufficientExpenseData(previous.expenseActual)
  ) {
    return null;
  }

  if (current.expenseActual > previous.expenseActual) {
    return null;
  }

  const savings = previous.expenseActual - current.expenseActual;
  if (
    current.expenseActual < previous.expenseActual &&
    savingsMeetsThreshold(savings, previous.expenseActual)
  ) {
    if (savings >= MONTH_OVER_MONTH_MIN_SAVINGS_EUR * 2) {
      return {
        chip: `${formatMoney(savings, currency, true, formatLocale)} ${copy.monthOverMonthBetterThanLast}`,
        amount: savings,
      };
    }
    return {
      chip: formatFamilyWealthMessage(copy.monthOverMonthSpentTemplate, {
        current: formatMoney(
          current.expenseActual,
          currency,
          true,
          formatLocale,
        ),
        previous: formatMoney(
          previous.expenseActual,
          currency,
          true,
          formatLocale,
        ),
        lastMonth: copy.monthOverMonthSpentVsLast,
      }),
      amount: savings,
    };
  }

  if (
    previous.expensePlanned > 0 &&
    current.expensePlanned > 0 &&
    current.expenseActual <= previous.expenseActual
  ) {
    const previousOverspend = previous.expenseActual - previous.expensePlanned;
    const currentOverspend = current.expenseActual - current.expensePlanned;
    const overspendThreshold =
      previous.expensePlanned * MONTH_OVER_MONTH_MIN_PLAN_OVERSPEND_RATIO;
    if (
      previousOverspend >= overspendThreshold &&
      currentOverspend <= 0 &&
      previousOverspend - currentOverspend >= MONTH_OVER_MONTH_MIN_SAVINGS_EUR
    ) {
      return { chip: copy.monthOverMonthOnTrackVsPlan, amount: null };
    }
  }

  return null;
}

export function buildMonthOverMonthChip(
  currentMonthRows: MonthOverMonthBudgetRow[],
  previousMonthRows: MonthOverMonthBudgetRow[],
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  formatLocale?: string,
): string | null {
  return (
    buildMonthOverMonthChipParts(
      currentMonthRows,
      previousMonthRows,
      copy,
      formatLocale,
    )?.chip ?? null
  );
}

export function bridgeMonthlyRecapPeriodKey(
  year: number,
  month: number,
): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function bridgeMonthlyRecapTitle(
  monthLabelText: string,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): string {
  return formatFamilyWealthMessage(copy.monthlyRecapTitleTemplate, {
    monthLabel: monthLabelText,
  });
}

export type BridgeMonthlyRecapBuildInput = {
  year: number;
  month: number;
  hasHousehold: boolean;
  hasPortfolio: boolean;
  incomeActual: number;
  expenseActual: number;
  totalAum: number;
  dayChangePct: number | null;
  trendPct: number | null;
  trendDirection: FamilyWealthTrendDirection | null;
};

export function buildBridgeMonthlyRecapHighlights(
  input: BridgeMonthlyRecapBuildInput,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  formatLocale?: string,
  currency = DEFAULT_PORTFOLIO_BASE,
): BridgeMonthlyRecapHighlight[] {
  const fmt = (value: number, precise = true) =>
    formatMoney(value, currency, precise, formatLocale);
  const highlights: BridgeMonthlyRecapHighlight[] = [];

  if (
    input.hasHousehold &&
    (input.incomeActual > 0 || input.expenseActual > 0)
  ) {
    if (input.expenseActual > 0) {
      highlights.push({
        id: "household-spend",
        label: copy.monthlyRecapHighlightSpent,
        value: fmt(input.expenseActual, true),
      });
    }
    if (input.incomeActual > 0) {
      highlights.push({
        id: "household-income",
        label: copy.monthlyRecapHighlightIncome,
        value: fmt(input.incomeActual, true),
      });
    }
    const net = input.incomeActual - input.expenseActual;
    highlights.push({
      id: "household-net",
      label: copy.monthlyRecapHighlightNet,
      value: fmt(net, true),
    });
  }

  if (input.hasPortfolio && input.totalAum > 0) {
    highlights.push({
      id: "portfolio-aum",
      label: copy.monthlyRecapHighlightFamilyWealth,
      value: fmt(input.totalAum, true),
    });
    if (input.dayChangePct != null && Number.isFinite(input.dayChangePct)) {
      highlights.push({
        id: "portfolio-day",
        label: copy.monthlyRecapHighlightToday,
        value: formatSignedPct(input.dayChangePct, formatLocale),
      });
    }
    if (input.trendPct != null) {
      highlights.push({
        id: "portfolio-trend",
        label: copy.monthlyRecapHighlightTrend30d,
        value: formatSignedPct(input.trendPct, formatLocale),
      });
    }
  }

  return highlights.slice(0, 4);
}

export function buildBridgeMonthlyRecapEncouragement(
  input: Pick<
    BridgeMonthlyRecapBuildInput,
    | "hasHousehold"
    | "hasPortfolio"
    | "incomeActual"
    | "expenseActual"
    | "dayChangePct"
    | "trendDirection"
  >,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): string {
  const householdOnly = focus === "household";
  const net = input.incomeActual - input.expenseActual;

  if (input.hasHousehold && input.incomeActual > 0 && net > 0) {
    return copy.monthlyRecapEncourageAhead;
  }
  if (input.hasHousehold && input.expenseActual > 0 && net < 0) {
    return copy.monthlyRecapEncourageBehind;
  }

  // Skip equity / market pulses when the captain only manages household.
  if (!householdOnly) {
    if (
      input.hasPortfolio &&
      input.dayChangePct != null &&
      input.dayChangePct > 0.3
    ) {
      return copy.monthlyRecapEncourageGoodDay;
    }
    if (
      input.hasPortfolio &&
      input.dayChangePct != null &&
      input.dayChangePct < -0.5
    ) {
      return copy.monthlyRecapEncourageDip;
    }
    if (input.trendDirection === "up") {
      return copy.monthlyRecapEncourageTrendUp;
    }
    if (input.hasHousehold && input.hasPortfolio) {
      return copy.monthlyRecapEncourageBoth;
    }
  }

  if (input.hasHousehold) {
    return copy.monthlyRecapEncourageHousehold;
  }
  return householdOnly
    ? copy.monthlyRecapEncourageDefaultHousehold
    : copy.monthlyRecapEncourageDefault;
}

export type AttentionExpenseCategoryReason =
  | "overspend"
  | "high_spend_variance"
  | "top_spend";

export type AttentionExpenseCategory = {
  category: string;
  actual: number;
  planned: number;
  variance: number;
  reason: AttentionExpenseCategoryReason;
};

const TOP_CATEGORY_CTA_MAX_LABEL_LENGTH = 28;

/** Calm CTA — specific when the category name is short and clear. */
export function bridgeMonthlyRecapTopCategoryCta(
  category: string | null,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): string {
  const trimmed = category?.trim() ?? "";
  if (!trimmed || trimmed.length > TOP_CATEGORY_CTA_MAX_LABEL_LENGTH) {
    return copy.monthlyRecapTopCategoryCta;
  }
  return formatFamilyWealthMessage(copy.monthlyRecapTopCategorySpecific, {
    category: trimmed,
  });
}

/** Actuals deep-link for the recap period. */
export function bridgeMonthlyRecapActualsHref(
  year: number,
  month: number,
): string {
  return `/budget/spend?year=${year}&month=${month}`;
}

/** Live investment report — realized P&L (no phantom /reports/dashboard). */
export function bridgeMonthlyRecapReportsHref(): string {
  return "/reports/realized";
}

export function bridgeMonthlyRecapTopCategoryHref(
  year: number,
  month: number,
  category: string,
): string {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
    category,
  });
  return `/budget/spend?${params.toString()}`;
}

export type BridgeMonthlyRecapActionKind =
  | "actuals"
  | "topCategory"
  | "reports"
  | "snapshot";

export type BridgeMonthlyRecapNavAction = {
  kind: "actuals" | "topCategory" | "reports";
  href: string;
  label: string;
  emphasis: "primary" | "secondary";
};

export type BridgeMonthlyRecapSnapshotAction = {
  kind: "snapshot";
  label: string;
  emphasis: "secondary";
};

export type BridgeMonthlyRecapAction =
  | BridgeMonthlyRecapNavAction
  | BridgeMonthlyRecapSnapshotAction;

/**
 * Snapshot secondary label — never promise Share when only download works.
 */
export function bridgeMonthlyRecapSnapshotCtaLabel(
  canShare: boolean,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): string {
  return canShare
    ? copy.monthlyRecapSnapshotShareCta
    : copy.monthlyRecapSnapshotDownloadCta;
}

/**
 * One gold primary + at most one secondary — never a CTA wall.
 * Household → Actuals primary; secondary prefers top category, then family
 * snapshot (partner loop), then investment report.
 * Portfolio-only → investment report primary.
 */
export function resolveBridgeMonthlyRecapActions(input: {
  year: number;
  month: number;
  hasHousehold: boolean;
  hasPortfolio: boolean;
  topExpenseCategory: string | null;
  /** When true, secondary may be family snapshot share/download. */
  snapshotEligible?: boolean;
  /** Browser Web Share for files — drives snapshot CTA wording. */
  canShareSnapshot?: boolean;
  copy?: FamilyWealthCopy;
}): BridgeMonthlyRecapAction[] {
  const copy = input.copy ?? EN_FAMILY_WEALTH_COPY_EXPORT;
  const actions: BridgeMonthlyRecapAction[] = [];
  const snapshotEligible = input.snapshotEligible === true;
  const canShareSnapshot = input.canShareSnapshot === true;

  if (input.hasHousehold) {
    actions.push({
      kind: "actuals",
      href: bridgeMonthlyRecapActualsHref(input.year, input.month),
      label: copy.monthlyRecapActualsCta,
      emphasis: "primary",
    });

    const category = input.topExpenseCategory?.trim() ?? "";
    if (category) {
      actions.push({
        kind: "topCategory",
        href: bridgeMonthlyRecapTopCategoryHref(
          input.year,
          input.month,
          category,
        ),
        label: bridgeMonthlyRecapTopCategoryCta(category, copy),
        emphasis: "secondary",
      });
    } else if (snapshotEligible) {
      actions.push({
        kind: "snapshot",
        label: bridgeMonthlyRecapSnapshotCtaLabel(canShareSnapshot, copy),
        emphasis: "secondary",
      });
    } else if (input.hasPortfolio) {
      actions.push({
        kind: "reports",
        href: bridgeMonthlyRecapReportsHref(),
        label: copy.monthlyRecapReportsCta,
        emphasis: "secondary",
      });
    }
    return actions;
  }

  if (input.hasPortfolio) {
    actions.push({
      kind: "reports",
      href: bridgeMonthlyRecapReportsHref(),
      label: copy.monthlyRecapReportsCta,
      emphasis: "primary",
    });
  }

  return actions;
}

export const ASK_WESTARA_RECAP_TOP_SPEND_LIMIT = 3;

export function resolveTopExpenseCategories(
  rows: Array<{ category: string; flow: string; actual: number }>,
  limit = ASK_WESTARA_RECAP_TOP_SPEND_LIMIT,
): { category: string; actual: number }[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (
      row.flow !== "expense" ||
      row.actual <= 0 ||
      excludesFromBudgetTotals(row)
    ) {
      continue;
    }
    totals.set(row.category, (totals.get(row.category) ?? 0) + row.actual);
  }
  return [...totals.entries()]
    .map(([category, actual]) => ({ category, actual }))
    .sort((a, b) => b.actual - a.actual)
    .slice(0, Math.max(0, limit));
}

export function resolveTopExpenseCategory(
  rows: Array<{ category: string; flow: string; actual: number }>,
): { category: string; actual: number } | null {
  return resolveTopExpenseCategories(rows, 1)[0] ?? null;
}

/**
 * Category that needs the most attention this month:
 * 1) highest overspend vs plan, else
 * 2) highest actual spend among categories with plan variance, else
 * 3) highest absolute expense spend.
 */
export function resolveAttentionExpenseCategory(
  rows: Array<{
    category: string;
    flow: string;
    actual: number;
    planned: number;
  }>,
): AttentionExpenseCategory | null {
  const expenses = rows.filter(
    (row) =>
      row.flow === "expense" &&
      row.actual > 0 &&
      !excludesFromBudgetTotals(row),
  );
  if (expenses.length === 0) return null;

  let topOverspend: AttentionExpenseCategory | null = null;
  for (const row of expenses) {
    if (row.planned <= 0) continue;
    const variance = row.actual - row.planned;
    if (variance <= 0) continue;
    if (!topOverspend || variance > topOverspend.variance) {
      topOverspend = {
        category: row.category,
        actual: row.actual,
        planned: row.planned,
        variance,
        reason: "overspend",
      };
    }
  }
  if (topOverspend) return topOverspend;

  let topVarianceSpend: AttentionExpenseCategory | null = null;
  for (const row of expenses) {
    if (row.planned <= 0) continue;
    const variance = row.actual - row.planned;
    if (variance === 0) continue;
    if (!topVarianceSpend || row.actual > topVarianceSpend.actual) {
      topVarianceSpend = {
        category: row.category,
        actual: row.actual,
        planned: row.planned,
        variance,
        reason: "high_spend_variance",
      };
    }
  }
  if (topVarianceSpend) return topVarianceSpend;

  const topSpend = resolveTopExpenseCategory(rows);
  if (!topSpend) return null;
  return {
    category: topSpend.category,
    actual: topSpend.actual,
    planned: 0,
    variance: topSpend.actual,
    reason: "top_spend",
  };
}

/** Ask Westara recap — compute-first, grouped so spend math is not mixed with breakdown. */
export const ASK_WESTARA_RECAP_MAX_CASHFLOW_DRIVERS = 4;

export type AskWestaraRecapDriverSource =
  | "monthly-recap"
  | "day-drivers"
  | "top-spend";

export type AskWestaraRecapGroupId = "cashflow" | "categories" | "markets";

export type AskWestaraRecapDriver = {
  id: string;
  source: AskWestaraRecapDriverSource;
  group: AskWestaraRecapGroupId;
  label: string;
  value: string;
};

export const ASK_WESTARA_RECAP_GROUP_ORDER: AskWestaraRecapGroupId[] = [
  "cashflow",
  "categories",
  "markets",
];

export function groupAskWestaraRecapDrivers(
  drivers: readonly AskWestaraRecapDriver[],
): { id: AskWestaraRecapGroupId; drivers: AskWestaraRecapDriver[] }[] {
  const groups: {
    id: AskWestaraRecapGroupId;
    drivers: AskWestaraRecapDriver[];
  }[] = [];
  for (const id of ASK_WESTARA_RECAP_GROUP_ORDER) {
    const rows = drivers.filter((driver) => driver.group === id);
    if (rows.length > 0) groups.push({ id, drivers: rows });
  }
  return groups;
}

function askRecapDriverLabels(formatLocale?: string): {
  vsLastMonth: string;
  dayMovers: string;
} {
  const lang = (formatLocale ?? "en").slice(0, 2).toLowerCase();
  if (lang === "de") {
    return { vsLastMonth: "vs. letzter Monat", dayMovers: "Heute" };
  }
  if (lang === "el") {
    return { vsLastMonth: "vs προηγ. μήνα", dayMovers: "Σήμερα" };
  }
  if (lang === "ru") {
    return { vsLastMonth: "к прошл. месяцу", dayMovers: "Сегодня" };
  }
  return { vsLastMonth: "vs last month", dayMovers: "Today" };
}

export function buildAskWestaraRecapDrivers(input: {
  recap: Pick<
    BridgeMonthlyRecapSnapshot,
    | "highlights"
    | "monthOverMonthChip"
    | "topExpenseCategory"
    | "topExpenseActual"
    | "monthLabel"
  > & {
    monthOverMonthAmount?: number | null;
    topSpendCategories?: { category: string; actual: number }[];
  };
  dayDriverSymbols?: readonly string[] | null;
  formatLocale?: string;
  currency?: string;
}): AskWestaraRecapDriver[] {
  const currency = input.currency ?? DEFAULT_PORTFOLIO_BASE;
  const drivers: AskWestaraRecapDriver[] = [];
  const used = new Set<string>();
  let cashflowCount = 0;

  const push = (driver: AskWestaraRecapDriver) => {
    if (used.has(driver.id)) return;
    if (
      driver.group === "cashflow" &&
      cashflowCount >= ASK_WESTARA_RECAP_MAX_CASHFLOW_DRIVERS
    ) {
      return;
    }
    const label = driver.label.trim();
    const value = driver.value.trim();
    if (!label && !value) return;
    used.add(driver.id);
    if (driver.group === "cashflow") cashflowCount += 1;
    drivers.push({
      ...driver,
      label,
      value,
    });
  };

  const highlight = (id: string) =>
    input.recap.highlights.find((row) => row.id === id);

  const spend = highlight("household-spend");
  if (spend) {
    push({
      id: "household-spend",
      source: "monthly-recap",
      group: "cashflow",
      label: spend.label,
      value: spend.value,
    });
  }

  const income = highlight("household-income");
  if (income) {
    push({
      id: "household-income",
      source: "monthly-recap",
      group: "cashflow",
      label: income.label,
      value: income.value,
    });
  }

  const net = highlight("household-net");
  if (net) {
    push({
      id: "household-net",
      source: "monthly-recap",
      group: "cashflow",
      label: net.label,
      value: net.value,
    });
  }

  if (input.recap.monthOverMonthChip?.trim()) {
    const labels = askRecapDriverLabels(input.formatLocale);
    const amount = input.recap.monthOverMonthAmount;
    push({
      id: "month-over-month",
      source: "monthly-recap",
      group: "cashflow",
      label:
        amount != null && Number.isFinite(amount)
          ? labels.vsLastMonth
          : input.recap.monthLabel,
      value:
        amount != null && Number.isFinite(amount)
          ? formatMoney(amount, currency, true, input.formatLocale)
          : input.recap.monthOverMonthChip.trim(),
    });
  }

  const spendCategories =
    input.recap.topSpendCategories && input.recap.topSpendCategories.length > 0
      ? input.recap.topSpendCategories.slice(
          0,
          ASK_WESTARA_RECAP_TOP_SPEND_LIMIT,
        )
      : input.recap.topExpenseCategory?.trim() &&
          input.recap.topExpenseActual != null
        ? [
            {
              category: input.recap.topExpenseCategory.trim(),
              actual: input.recap.topExpenseActual,
            },
          ]
        : [];
  for (const [index, row] of spendCategories.entries()) {
    const category = row.category.trim();
    if (!category || row.actual <= 0) continue;
    push({
      id: `top-spend-${index}`,
      source: "top-spend",
      group: "categories",
      label: category,
      value: formatMoney(row.actual, currency, true, input.formatLocale),
    });
  }

  const symbols: string[] = [];
  for (const raw of input.dayDriverSymbols ?? []) {
    const symbol = raw.trim();
    if (!symbol) continue;
    symbols.push(symbol);
    if (symbols.length >= BRIDGE_DAY_DRIVERS_LIMIT) break;
  }
  if (symbols.length > 0) {
    push({
      id: "day-drivers",
      source: "day-drivers",
      group: "markets",
      label: askRecapDriverLabels(input.formatLocale).dayMovers,
      value: symbols.join(" · "),
    });
  }

  return drivers;
}

export function emptyBridgeMonthlyRecapSnapshot(
  year: number,
  month: number,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
  timeZone = "Europe/Berlin",
): BridgeMonthlyRecapSnapshot {
  const label = monthLabel(month); // empty path — locale not critical for zero state
  return {
    periodKey: bridgeMonthlyRecapPeriodKey(year, month),
    year,
    month,
    monthLabel: label,
    timeZone,
    hasHousehold: false,
    hasPortfolio: false,
    incomePlanned: null,
    incomeActual: null,
    expensePlanned: null,
    expenseActual: null,
    netActual: null,
    previousPeriod: null,
    priorSameDayNet: null,
    topExpenseCategory: null,
    topExpenseActual: null,
    topSpendCategories: [],
    spendGravity: [],
    spendGravityWindows: EMPTY_BRIDGE_CASHFLOW_SPEND_WINDOWS,
    totalAum: null,
    dayChangePct: null,
    trendPct: null,
    trendDirection: null,
    highlights: [],
    encouragementLine:
      focus === "household"
        ? copy.monthlyRecapEncourageDefaultHousehold
        : copy.monthlyRecapEncourageDefault,
    monthOverMonthChip: null,
    monthOverMonthAmount: null,
    cashflowTrend: [],
    cashflowDaily: EMPTY_BRIDGE_CASHFLOW_DAILY_PAIR,
    cashflowYtd: null,
    dayDriverSymbols: null,
  };
}
