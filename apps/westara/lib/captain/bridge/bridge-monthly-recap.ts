import "server-only";

import { buildCategoryGravityFromBudgetRows } from "@/lib/captain/ai/cfo-pack-shared";
import { buildBridgeCashflowDailyPair } from "@/lib/captain/bridge/bridge-cashflow-daily-shared";
import {
  priorMonthSameDayNet,
  summarizeGlanceCashFlowThroughDay,
} from "@/lib/captain/bridge/bridge-cashflow-glance-truth-shared";
import { isCalendarMonthClosed } from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import {
  buildBridgeCashflowTrendFromBudgetRows,
  buildBridgeCashflowYtdFromBudgetRows,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";
import { buildBridgeCategoryPlanRows } from "@/lib/captain/bridge/bridge-category-plan-shared";
import {
  type BridgeMonthlyRecapSnapshot,
  bridgeMonthlyRecapPeriodKey,
  buildBridgeCashflowSpendWindows,
  buildBridgeMonthlyRecapEncouragement,
  buildBridgeMonthlyRecapHighlights,
  buildMonthOverMonthChipParts,
  emptyBridgeMonthlyRecapSnapshot,
  previousBudgetPeriod,
  resolveTopExpenseCategories,
  resolveTopExpenseCategory,
} from "@/lib/captain/bridge/bridge-monthly-recap-shared";
import { getBridgeNetWorthTrend } from "@/lib/captain/bridge/family-wealth";
import {
  bridgeNetWorthTodayYmd,
  sliceBridgeNetWorthTrend,
} from "@/lib/captain/bridge/family-wealth-shared";
import { getBudgetRows } from "@/lib/captain/budget";
import {
  filterBudgetByYearMonth,
  monthLabel,
  summarizeMonthCashFlow,
} from "@/lib/captain/budget/budget-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { periodFromBudgetTransactionDate } from "@/lib/captain/budget/budget-transactions-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { getFamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-server";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  calendarDatePartsInTimeZone,
  calendarPeriodInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { getCaptainFocus } from "@/lib/captain/profile/user-settings";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";

function hasHouseholdMonthActivity(
  rows: Awaited<ReturnType<typeof getBudgetRows>>,
  transactions: Awaited<ReturnType<typeof getBudgetTransactions>>,
  year: number,
  month: number,
): boolean {
  const monthTransactions = transactions.filter((row) => {
    const period = periodFromBudgetTransactionDate(row.date);
    return period?.year === year && period?.month === month;
  });
  if (monthTransactions.length > 0) return true;
  const monthRows = filterBudgetByYearMonth(rows, year, month);
  return monthRows.some((row) => row.actual > 0);
}

export type BridgeMonthlyRecapBridgeSlice = {
  hasFleetData: boolean;
  totalAum: number;
  dayChangePct: number | null;
  dayDrivers: { symbols: string[] } | null;
};

export type BridgeMonthlyRecapPreload = {
  bridge: BridgeMonthlyRecapBridgeSlice;
  budgetRows?: Awaited<ReturnType<typeof getBudgetRows>>;
  actuals?: Awaited<ReturnType<typeof getBudgetTransactions>>;
  /**
   * Prior calendar month bookings. When set (including `[]`), the recap does
   * not fetch them again. Omitted callers keep the open-month fetch.
   */
  previousMonthTransactions?: Awaited<ReturnType<typeof getBudgetTransactions>>;
  trend?: Awaited<ReturnType<typeof getBridgeNetWorthTrend>>;
};

/** Server snapshot for the gentle monthly recap card on Bridge. */
export async function getBridgeMonthlyRecapSnapshot(
  userId: string,
  localeCopy: FamilyWealthCopy | undefined,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  preload: BridgeMonthlyRecapPreload,
): Promise<BridgeMonthlyRecapSnapshot> {
  const [copy, locale, focus, profile] = await Promise.all([
    localeCopy ?? getFamilyWealthCopy(),
    resolveRequestLocale(),
    getCaptainFocus(userId),
    getCaptainProfile(userId),
  ]);
  const formatLocale = formatLocaleForUiLocale(locale);
  const timeZone = profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE;
  const { year, month } = calendarPeriodInTimeZone(timeZone);

  const { year: previousYear, month: previousMonth } = previousBudgetPeriod(
    year,
    month,
  );
  // Prior-same-day net is only shown on the open month; skip the fetch when closed.
  const monthClosed = isCalendarMonthClosed(year, month, new Date(), timeZone);
  const [rows, transactions, previousMonthTransactions, loadedTrend] =
    await Promise.all([
      preload.budgetRows ?? getBudgetRows(userId, personFilter),
      preload.actuals ??
        getBudgetTransactions(userId, { year, month }, personFilter),
      preload.previousMonthTransactions !== undefined
        ? Promise.resolve(preload.previousMonthTransactions)
        : monthClosed
          ? Promise.resolve([])
          : getBudgetTransactions(
              userId,
              { year: previousYear, month: previousMonth },
              personFilter,
            ),
      "trend" in preload
        ? Promise.resolve(preload.trend)
        : getBridgeNetWorthTrend(
            userId,
            preload.bridge.hasFleetData,
            undefined,
            personFilter,
          ),
    ]);
  const trend = loadedTrend ?? null;
  const bridge = preload.bridge;

  const hasHousehold = hasHouseholdMonthActivity(
    rows,
    transactions,
    year,
    month,
  );
  const hasPortfolio = bridge.hasFleetData && bridge.totalAum > 0;
  const { day: asOfDay } = calendarDatePartsInTimeZone(timeZone);
  const priorSameDayNet = monthClosed
    ? null
    : priorMonthSameDayNet(
        previousMonthTransactions,
        previousYear,
        previousMonth,
        asOfDay,
      );
  const previousMonthRows = filterBudgetByYearMonth(
    rows,
    previousYear,
    previousMonth,
  );
  const previousCashFlow = summarizeMonthCashFlow(previousMonthRows);
  const previousHasAnySignal =
    previousCashFlow.incomeActual > 0 ||
    previousCashFlow.expenseActual > 0 ||
    previousCashFlow.incomePlanned > 0 ||
    previousCashFlow.expensePlanned > 0 ||
    previousMonthRows.length > 0;
  const previousTopExpense = previousHasAnySignal
    ? resolveTopExpenseCategory(previousMonthRows)
    : null;
  const previousSpendGravity = previousHasAnySignal
    ? buildCategoryGravityFromBudgetRows(previousMonthRows, "expense")
    : [];
  const previousPeriod = previousHasAnySignal
    ? {
        year: previousYear,
        month: previousMonth,
        monthLabel: monthLabel(previousMonth, formatLocale),
        incomePlanned: previousCashFlow.incomePlanned,
        incomeActual: previousCashFlow.incomeActual,
        expensePlanned: previousCashFlow.expensePlanned,
        expenseActual: previousCashFlow.expenseActual,
        netActual: previousCashFlow.netActual,
        topExpenseCategory: previousTopExpense?.category ?? null,
        topExpenseActual: previousTopExpense?.actual ?? null,
        spendGravity: previousSpendGravity,
        categoryPlan: buildBridgeCategoryPlanRows(previousMonthRows),
      }
    : null;

  const cashflowTrend = buildBridgeCashflowTrendFromBudgetRows(
    rows,
    year,
    month,
    formatLocale,
  );
  const cashflowYtd = buildBridgeCashflowYtdFromBudgetRows(
    rows,
    year,
    month,
    formatLocale,
  );
  const cashflowDaily = buildBridgeCashflowDailyPair({
    currentBookings: transactions,
    previousBookings: previousMonthTransactions,
    year,
    month,
    previousYear,
    previousMonth,
    asOfDay,
    monthClosed,
  });
  const spendGravityWindows = buildBridgeCashflowSpendWindows(
    rows,
    cashflowTrend,
  );

  if (!hasHousehold && !hasPortfolio) {
    return {
      ...emptyBridgeMonthlyRecapSnapshot(year, month, copy, focus, timeZone),
      // Still attach last month for Bridge cashflow when onboarding has household.
      previousPeriod,
      priorSameDayNet,
      cashflowTrend,
      cashflowYtd,
      cashflowDaily,
      spendGravityWindows,
      dayDriverSymbols: bridge.dayDrivers?.symbols ?? null,
    };
  }

  const monthRows = filterBudgetByYearMonth(rows, year, month);
  const monthOverMonth = hasHousehold
    ? buildMonthOverMonthChipParts(
        monthRows,
        previousMonthRows,
        copy,
        formatLocale,
      )
    : null;
  const cashFlow = summarizeMonthCashFlow(monthRows);
  // Open month: the cards say "bis {today}". Rollup rows include later dates.
  const openMonthGlance = monthClosed
    ? null
    : summarizeGlanceCashFlowThroughDay(transactions, year, month, asOfDay);
  const incomeActual = openMonthGlance?.incomeActual ?? cashFlow.incomeActual;
  const expenseActual =
    openMonthGlance?.expenseActual ?? cashFlow.expenseActual;
  const netActual = openMonthGlance?.netActual ?? cashFlow.netActual;
  const trend30 = trend
    ? sliceBridgeNetWorthTrend(trend, "30d", bridgeNetWorthTodayYmd())
    : null;
  const buildInput = {
    year,
    month,
    hasHousehold,
    hasPortfolio,
    incomeActual,
    expenseActual,
    totalAum: bridge.totalAum,
    dayChangePct: bridge.dayChangePct,
    trendPct: trend30?.trendPct ?? null,
    trendDirection: trend30?.trendDirection ?? null,
  };

  const highlights = buildBridgeMonthlyRecapHighlights(
    buildInput,
    copy,
    formatLocale,
  );
  const topSpendCategories = resolveTopExpenseCategories(monthRows);
  const topExpense = topSpendCategories[0] ?? null;
  const spendGravity = buildCategoryGravityFromBudgetRows(monthRows, "expense");

  return {
    periodKey: bridgeMonthlyRecapPeriodKey(year, month),
    year,
    month,
    monthLabel: monthLabel(month, formatLocale),
    timeZone,
    hasHousehold,
    hasPortfolio,
    // Closed months keep the rollup. An open month stops on today's bookings
    // so the "bis {date}" cards match that day. Plans stay the full month.
    incomePlanned: cashFlow.incomePlanned,
    incomeActual,
    expensePlanned: cashFlow.expensePlanned,
    expenseActual,
    netActual,
    // Always attach prior month when rows exist — Bridge cashflow toggle
    // uses onboarding hasHousehold, not only current-month activity.
    previousPeriod,
    priorSameDayNet,
    topExpenseCategory: topExpense?.category ?? null,
    topExpenseActual: topExpense?.actual ?? null,
    topSpendCategories,
    spendGravity,
    categoryPlan: hasHousehold ? buildBridgeCategoryPlanRows(monthRows) : [],
    spendGravityWindows,
    totalAum: hasPortfolio ? bridge.totalAum : null,
    dayChangePct: hasPortfolio ? bridge.dayChangePct : null,
    trendPct: trend30?.trendPct ?? null,
    trendDirection: trend30?.trendDirection ?? null,
    highlights,
    encouragementLine: buildBridgeMonthlyRecapEncouragement(
      buildInput,
      copy,
      focus,
    ),
    monthOverMonthChip: monthOverMonth?.chip ?? null,
    monthOverMonthAmount: monthOverMonth?.amount ?? null,
    cashflowTrend,
    cashflowDaily,
    cashflowYtd,
    dayDriverSymbols: bridge.dayDrivers?.symbols ?? null,
  };
}
