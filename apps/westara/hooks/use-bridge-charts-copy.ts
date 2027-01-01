"use client";

import type { useTranslations } from "next-intl";

import { safeRaw, safeT } from "@/hooks/use-bridge-copy-safe";
import { formatMessage } from "@/lib/i18n/message-format";

type BridgeTranslator = ReturnType<typeof useTranslations>;

function allocationGlanceCount(
  t: BridgeTranslator,
  key: string,
  count: number,
  fallback: (count: number) => string,
): string {
  const safeCount = Math.trunc(count);
  if (typeof t.has === "function" && !t.has(key)) return fallback(safeCount);
  try {
    const value = t(key, { count: safeCount });
    return typeof value === "string" && value.length > 0
      ? value
      : fallback(safeCount);
  } catch {
    return fallback(safeCount);
  }
}

/** Charts + household-overview copy for Bridge (split from use-bridge-copy). */
export function buildBridgeChartsCopy(t: BridgeTranslator) {
  return {
    charts: {
      allocation: safeT(t, "charts.allocation", "Allocation"),
      allocationOpenAria: safeT(
        t,
        "charts.allocationOpenAria",
        "Open investments in Holdings",
      ),
      allocationSubtitle: safeT(t, "charts.allocationSubtitle", "By category."),
      allocationSrOnly: safeT(
        t,
        "charts.allocationSrOnly",
        "Portfolio allocation by category",
      ),
      /**
       * Quiet count under Allokation. Empty when the book has neither
       * a class nor a position. Joined with a mid-dot.
       */
      allocationGlance: (classes: number, positions: number) => {
        const parts: string[] = [];
        if (classes > 0) {
          parts.push(
            allocationGlanceCount(
              t,
              "charts.allocationGlanceClasses",
              classes,
              (count) => (count === 1 ? `${count} class` : `${count} classes`),
            ),
          );
        }
        if (positions > 0) {
          parts.push(
            allocationGlanceCount(
              t,
              "charts.allocationGlancePositions",
              positions,
              (count) =>
                count === 1 ? `${count} position` : `${count} positions`,
            ),
          );
        }
        return parts.join(" · ");
      },
      holdingsSubtitle: safeT(
        t,
        "charts.holdingsSubtitle",
        "Largest positions by weight.",
      ),
      holdingsSrOnly: safeT(
        t,
        "charts.holdingsSrOnly",
        "Largest portfolio holdings by weight of total AUM",
      ),
      viewCategories: safeT(t, "charts.viewCategories", "Categories"),
      viewHoldings: safeT(t, "charts.viewHoldings", "Holdings"),
      viewAria: safeT(
        t,
        "charts.viewAria",
        "Allocation view: categories or holdings",
      ),
      holdingsOther: (count: number) =>
        formatMessage(safeRaw(t, "charts.holdingsOther", "Other ({count})"), {
          count,
        }),
      holdingsOtherFallback: safeT(t, "charts.holdingsOtherFallback", "Other"),
      holdingOpenAria: (symbol: string, pct: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.holdingOpenAria",
            "Open {symbol} in Holdings, {pct} of AUM",
          ),
          { symbol, pct },
        ),
      preciousMetalsOpenAria: (pct: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.preciousMetalsOpenAria",
            "Open precious metals in Holdings, {pct} of AUM",
          ),
          { pct },
        ),
      change7dAria: (pct: string) =>
        formatMessage(safeRaw(t, "charts.change7dAria", "7-day change {pct}"), {
          pct,
        }),
      change30dAria: (pct: string) =>
        formatMessage(
          safeRaw(t, "charts.change30dAria", "30-day change {pct}"),
          { pct },
        ),
      change90dAria: (pct: string) =>
        formatMessage(
          safeRaw(t, "charts.change90dAria", "90-day change {pct}"),
          { pct },
        ),
      /** Column headers above the allocation delta — short "7 T" / "30 T" / "90 T". */
      change7dShort: safeT(t, "charts.change7dShort", "7 d"),
      change30dShort: safeT(t, "charts.change30dShort", "30 d"),
      change90dShort: safeT(t, "charts.change90dShort", "90 d"),
      changeWindowSwitchAria: (current: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.changeWindowSwitchAria",
            "Return period {current}, click to switch between 7, 30, and 90 days",
          ),
          { current },
        ),
      factBtcShareHigh: (name: string, pct: string, months: number) =>
        formatMessage(
          safeRaw(
            t,
            "charts.factBtcShareHigh",
            "{name} {pct}: highest share in {months} months",
          ),
          { name, pct, months: String(months) },
        ),
      aumCenter: safeT(t, "charts.aumCenter", "AUM"),
      momentumHeatmap: safeT(t, "charts.momentumHeatmap", "Momentum heatmap"),
      heatmapSubtitle: safeT(
        t,
        "charts.heatmapSubtitle",
        "Top holdings by weight · tradable assets only",
      ),
      weightSuffix: (pct: string) =>
        formatMessage(safeRaw(t, "charts.weightSuffix", "{pct} wt"), {
          pct,
        }),
      noScoredHoldings: safeT(
        t,
        "charts.noScoredHoldings",
        "No scored holdings yet — momentum appears after prices update.",
      ),
      cashflow: safeT(t, "charts.cashflow", "Household cashflow"),
      cashflowTitleWithMonth: (month: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowTitleWithMonth", "{title} · {month}"),
          {
            title: safeT(t, "charts.cashflow", "Household cashflow"),
            month,
          },
        ),
      cashflowLast: safeT(t, "charts.cashflowLast", "Last month"),
      cashflowPeriodThis: safeT(t, "charts.cashflowPeriodThis", "This month"),
      cashflowPeriodLast: safeT(t, "charts.cashflowPeriodLast", "Last month"),
      cashflowPeriodAria: safeT(
        t,
        "charts.cashflowPeriodAria",
        "Cashflow period: this month or last month",
      ),
      cashflowSubtitle: (monthLabel: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowSubtitle", "Income, spend & net"),
          { monthLabel },
        ),
      cashflowSrOnly: (monthLabel: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.cashflowSrOnly",
            "Household cashflow for {monthLabel}: income, spending, and net",
          ),
          { monthLabel },
        ),
      cashflowNet: safeT(t, "charts.cashflowNet", "Net"),
      cashflowIncome: safeT(t, "charts.cashflowIncome", "Income"),
      cashflowSpend: safeT(t, "charts.cashflowSpend", "Spend"),
      cashflowRunway: safeT(t, "charts.cashflowRunway", "Runway"),
      cashflowRunwayHint: safeT(
        t,
        "charts.cashflowRunwayHint",
        "Months of cash",
      ),
      cashflowRunwayUnit: safeT(t, "charts.cashflowRunwayUnit", "months"),
      cashflowRunwayEmpty: safeT(
        t,
        "charts.cashflowRunwayEmpty",
        "Need 90 days of Actuals",
      ),
      cashflowSavings: safeT(t, "charts.cashflowSavings", "Savings 90d"),
      cashflowSavingsOwn: (amount: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.cashflowSavingsOwn",
            "of which {amount} is in your own savings accounts",
          ),
          { amount },
        ),
      cashflowSavingsHint: (d30: string, d365: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowSavingsHint", "30d {d30} · 365d {d365}"),
          { d30, d365 },
        ),
      cashflowSavingsWindow30: (value: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowSavingsHint30", "30d {value}"),
          { value, d30: value },
        ),
      cashflowSavingsWindow365: (value: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowSavingsHint365", "365d {value}"),
          { value, d365: value },
        ),
      cashflowSpendMultiple: (multiple: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.cashflowSpendMultiple",
            "Spend ≈ {multiple}× income",
          ),
          { multiple },
        ),
      cashflowMtdAsOf: (date: string) =>
        formatMessage(safeRaw(t, "charts.cashflowMtdAsOf", "to {date}"), {
          date,
        }),
      cashflowPriorMtd: (month: string, day: string, net: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowPriorMtd", "{month} 1–{day}: {net}"),
          { month, day, net },
        ),
      cashflowCategorizeFirst: safeT(
        t,
        "charts.cashflowCategorizeFirst",
        "Categorize first",
      ),
      /** KPI strip — spend vs expense plan (not SaaS Tarif). */
      cashflowPlanUsed: safeT(t, "charts.cashflowPlanUsed", "Of plan"),
      /** Plan gauge — what is still free in the month's spending plan. */
      cashflowPlanRoom: (amount: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowPlanRoom", "{amount} left in the plan"),
          { amount },
        ),
      /** Month savings rate — (income − spend) / income for the shown month. */
      cashflowSavingsMonth: safeT(
        t,
        "charts.cashflowSavingsMonth",
        "Savings rate (month)",
      ),
      /** Finanzierung card — repaid share of the household's loans. */
      cashflowLoanTitle: safeT(t, "charts.cashflowLoanTitle", "Financing"),
      /** A loan without Darlehensbetrag: the card asks for it (2026-12-22). */
      cashflowLoanPromptText: safeT(
        t,
        "charts.cashflowLoanPromptText",
        "Add the original loan amount to see here how much is already repaid.",
      ),
      cashflowLoanPromptCta: safeT(
        t,
        "charts.cashflowLoanPromptCta",
        "Add loan amount",
      ),
      cashflowLoanMoreCta: safeT(
        t,
        "charts.cashflowLoanMoreCta",
        "Add the loan amount for more loans",
      ),
      cashflowLoanRepaid: (pct: string) =>
        formatMessage(safeRaw(t, "charts.cashflowLoanRepaid", "{pct} repaid"), {
          pct,
        }),
      /** Raw „{pct} getilgt“ so the figure can be drawn inside the words. */
      cashflowLoanRepaidTemplate: safeRaw(
        t,
        "charts.cashflowLoanRepaid",
        "{pct} repaid",
      ),
      cashflowLoanRemaining: (amount: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowLoanRemaining", "Remaining {amount}"),
          { amount },
        ),
      cashflowLoanOriginal: (amount: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowLoanOriginal", "Loan {amount}"),
          { amount },
        ),
      /** Finanzierung card: financed real estate less what is still owed. */
      cashflowLoanEquity: safeT(
        t,
        "charts.cashflowLoanEquity",
        "Property less remaining debt",
      ),
      cashflowLoanEquityMany: safeT(
        t,
        "charts.cashflowLoanEquityMany",
        "Properties less remaining debt",
      ),
      /** Haushalt „Kategorien“ card: each category against its plan. */
      categoriesTitle: safeT(t, "charts.categoriesTitle", "Categories"),
      categoriesNoPlan: safeT(t, "charts.categoriesNoPlan", "no plan"),
      categoriesRowNoPlanAria: (category: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.categoriesRowNoPlanAria",
            "{category}: spent without a plan",
          ),
          { category },
        ),
      categoriesOverBy: (amount: string) =>
        formatMessage(
          safeRaw(t, "charts.categoriesOverBy", "{amount} over plan"),
          { amount },
        ),
      categoriesLeft: (amount: string) =>
        formatMessage(safeRaw(t, "charts.categoriesLeft", "{amount} left"), {
          amount,
        }),
      categoriesKeyPlan: safeT(t, "charts.categoriesKeyPlan", "plan"),
      heroNetLabel: (month: string) =>
        formatMessage(safeRaw(t, "charts.heroNetLabel", "Net in {month}"), {
          month,
        }),
      heroFlow: (income: string, spend: string) =>
        formatMessage(
          safeRaw(t, "charts.heroFlow", "{income} came in, {spend} went out."),
          { income, spend },
        ),
      heroPlanLabel: safeT(t, "charts.heroPlanLabel", "Spent of plan"),
      heroPlanOf: (spent: string, plan: string) =>
        formatMessage(safeRaw(t, "charts.heroPlanOf", "{spent} of {plan}"), {
          spent,
          plan,
        }),
      monthGlanceTitle: safeT(
        t,
        "charts.monthGlanceTitle",
        "Month at a glance",
      ),
      trendBest: safeT(t, "charts.trendBest", "Best month"),
      trendWorst: safeT(t, "charts.trendWorst", "Weakest month"),
      trendAverage: safeT(t, "charts.trendAverage", "Average per month"),
      heroNetHelp: safeT(
        t,
        "charts.heroNetHelp",
        "Income minus spending this month, without transfers between your accounts.",
      ),
      heroPlanHelp: safeT(
        t,
        "charts.heroPlanHelp",
        "This month's spending against your monthly plan.",
      ),
      glanceSavingsHelp: safeT(
        t,
        "charts.glanceSavingsHelp",
        "What is left of this month's income.",
      ),
      glanceRunwayHelp: safeT(
        t,
        "charts.glanceRunwayHelp",
        "Cash ÷ your average spending per month over the last 90 days.",
      ),
      glanceContractsHelp: safeT(
        t,
        "charts.glanceContractsHelp",
        "All running contracts as one monthly amount.",
      ),
      glanceNextHelp: safeT(
        t,
        "charts.glanceNextHelp",
        "The contract debited next, with the amount of its last debit.",
      ),
      trendHelp: safeT(
        t,
        "charts.trendHelp",
        "Income minus spending per month.",
      ),
      centerPositions: safeT(t, "charts.centerPositions", "positions"),
      heroNoPlanLabel: safeT(t, "charts.heroNoPlanLabel", "No plan yet"),
      heroNoPlanText: safeT(
        t,
        "charts.heroNoPlanText",
        "With a monthly plan you see here how much room is left.",
      ),
      heroNoPlanCta: safeT(t, "charts.heroNoPlanCta", "Make a plan"),
      goalsEmptyText: safeT(
        t,
        "charts.goalsEmptyText",
        "Set a goal, for a holiday or a rainy-day fund.",
      ),
      goalsEmptyCta: safeT(t, "charts.goalsEmptyCta", "Add a savings goal"),
      categoriesHelp: safeT(
        t,
        "charts.categoriesHelp",
        "Only what is over plan gets a row. Everything within plan is the last line, with its room.",
      ),
      categoriesOverCount: (count: number) =>
        formatMessage(
          safeRaw(t, "charts.categoriesOverCount", "{count} over plan"),
          { count: String(count) },
        ),
      categoriesViewAria: safeT(
        t,
        "charts.categoriesViewAria",
        "Categories view",
      ),
      categoriesViewTable: safeT(t, "charts.categoriesViewTable", "Table"),
      categoriesViewDeviation: safeT(
        t,
        "charts.categoriesViewDeviation",
        "Deviation",
      ),
      categoriesUnassignedRest: safeT(
        t,
        "charts.categoriesUnassignedRest",
        "still without a category",
      ),
      categoriesAssign: safeT(t, "charts.categoriesAssign", "Assign"),
      categoriesColOver: safeT(t, "charts.categoriesColOver", "Over plan"),
      categoriesColActual: safeT(t, "charts.categoriesColActual", "Spent"),
      categoriesColPlan: safeT(t, "charts.categoriesColPlan", "Plan"),
      categoriesColDiff: safeT(t, "charts.categoriesColDiff", "Difference"),
      categoriesRowOverSpoken: (
        category: string,
        actual: string,
        plan: string,
        over: string,
      ) =>
        formatMessage(
          safeRaw(
            t,
            "charts.categoriesRowOverSpoken",
            "{category}: {actual} spent, plan {plan}, {over} over plan",
          ),
          { category, actual, plan, over },
        ),
      categoriesOverMore: (count: number) =>
        formatMessage(
          safeRaw(t, "charts.categoriesOverMore", "{count} more over plan"),
          { count: String(count) },
        ),
      categoriesWithinLine: (count: number, amount: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.categoriesWithinLine",
            "{count} more within plan · together {amount} left",
          ),
          { count: String(count), amount },
        ),
      categoriesAllWithin: (count: number, amount: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.categoriesAllWithin",
            "All {count} within plan · together {amount} left",
          ),
          { count: String(count), amount },
        ),
      categoriesDeviationRoom: safeT(
        t,
        "charts.categoriesDeviationRoom",
        "← room in the plan",
      ),
      categoriesDeviationOver: safeT(
        t,
        "charts.categoriesDeviationOver",
        "over plan →",
      ),
      centerClasses: safeT(t, "charts.centerClasses", "classes"),
      monthGlanceNextDebit: safeT(
        t,
        "charts.monthGlanceNextDebit",
        "Next debit",
      ),
      cashflowPlanHint: (amount: string) =>
        formatMessage(safeRaw(t, "charts.cashflowPlanHint", "Plan {amount}"), {
          amount,
        }),
      cashflowOfPlan: (pct: string) =>
        formatMessage(safeRaw(t, "charts.cashflowOfPlan", "{pct} of plan"), {
          pct,
        }),
      cashflowTrendLabel: (count: number) =>
        formatMessage(
          safeRaw(t, "charts.cashflowTrendLabel", "{count}-month net"),
          { count: String(count) },
        ),
      cashflowTrendTitle: safeT(t, "charts.cashflowTrendTitle", "Net"),
      cashflowTrendWindowMonth: safeT(
        t,
        "charts.cashflowTrendWindowMonth",
        "Month",
      ),
      cashflowTrendWindow6m: safeT(t, "charts.cashflowTrendWindow6m", "6m"),
      cashflowTrendWindowYear: (year: number) =>
        formatMessage(safeRaw(t, "charts.cashflowTrendWindowYear", "{year}"), {
          year: String(year),
        }),
      cashflowTrendWindowAria: safeT(
        t,
        "charts.cashflowTrendWindowAria",
        "Cashflow window",
      ),
      cashflowDailyTitle: safeT(t, "charts.cashflowDailyTitle", "Spend"),
      cashflowDailyAria: (month: string, day: string, amount: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.cashflowDailyAria",
            "Daily spend in {month} through day {day}, latest {amount}",
          ),
          { month, day, amount },
        ),
      cashflowDailyAvg: (amount: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowDailyAvg", "4-wk avg {amount}"),
          { amount },
        ),
      cashflowDailyBarAria: (day: string, amount: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowDailyBarAria", "Day {day}: {amount}"),
          { day, amount },
        ),
      cashflowDailyBarAbove: (day: string, amount: string) =>
        formatMessage(
          safeRaw(
            t,
            "charts.cashflowDailyBarAbove",
            "Day {day}: {amount}, above the 4-week average",
          ),
          { day, amount },
        ),
      cashflowTrendHint: safeT(t, "charts.cashflowTrendHint", "Income − spend"),
      cashflowTrendAria: (
        count: number,
        fromLabel: string,
        toLabel: string,
        lastNet: string,
      ) =>
        formatMessage(
          safeRaw(
            t,
            "charts.cashflowTrendAria",
            "Net cashflow over {count} months from {fromLabel} to {toLabel}, latest {lastNet}",
          ),
          {
            count: String(count),
            fromLabel,
            toLabel,
            lastNet,
          },
        ),
      cashflowTopSpend: safeT(t, "charts.cashflowTopSpend", "Top spend"),
      cashflowTopSpendLine: (category: string, amount: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowTopSpendLine", "{category} · {amount}"),
          { category, amount },
        ),
      cashflowTopSpendRest: safeT(t, "charts.cashflowTopSpendRest", "Rest"),
      cashflowTopSpendStackAria: safeT(
        t,
        "charts.cashflowTopSpendStackAria",
        "Share of the top three spend categories",
      ),
      /** Year-to-date net — situation KPI (not SaaS Tarif). */
      cashflowYtd: safeT(t, "charts.cashflowYtd", "YTD net"),
      cashflowYtdHint: (year: number) =>
        formatMessage(safeRaw(t, "charts.cashflowYtdHint", "{year}"), {
          year: String(year),
        }),
      /** Year + quiet of-plan when YTD expense plan exists. */
      cashflowYtdHintWithPlan: (year: number, ofPlan: string) =>
        formatMessage(
          safeRaw(t, "charts.cashflowYtdHintWithPlan", "{year} · {ofPlan}"),
          { year: String(year), ofPlan },
        ),
      cashflowPaceOnTrack: safeT(
        t,
        "charts.cashflowPaceOnTrack",
        "On track for the month",
      ),
      cashflowPaceComfortable: safeT(
        t,
        "charts.cashflowPaceComfortable",
        "Comfortable vs calendar",
      ),
      cashflowPaceTight: safeT(
        t,
        "charts.cashflowPaceTight",
        "Tight vs calendar",
      ),
      cashflowPaceOverPlan: safeT(
        t,
        "charts.cashflowPaceOverPlan",
        "Over plan this month",
      ),
      cashflowPaceClosedUnderPlan: safeT(
        t,
        "charts.cashflowPaceClosedUnderPlan",
        "Under plan",
      ),
      cashflowPaceClosedOnPlan: safeT(
        t,
        "charts.cashflowPaceClosedOnPlan",
        "On plan",
      ),
      cashflowPaceClosedOverPlan: safeT(
        t,
        "charts.cashflowPaceClosedOverPlan",
        "Over plan",
      ),
      cashflowEmpty: safeT(
        t,
        "charts.cashflowEmpty",
        "Log a few expenses or income lines to see this month's cashflow.",
      ),
      cashflowEmptyWithLast: safeT(
        t,
        "charts.cashflowEmptyWithLast",
        "Nothing logged this month yet — switch period above, or open Actuals.",
      ),
      cashflowEmptyLast: safeT(
        t,
        "charts.cashflowEmptyLast",
        "Nothing logged last month.",
      ),
      recentActivity: safeT(t, "charts.recentActivity", "Recent activity"),
      recentActivityAria: safeT(
        t,
        "charts.recentActivityAria",
        "Latest Actuals and logbook events",
      ),
      recentBookings: safeT(t, "charts.recentBookings", "Latest bookings"),
      recentBookingsAria: safeT(
        t,
        "charts.recentBookingsAria",
        "Newest income and spending",
      ),
      recentTrades: safeT(t, "charts.recentTrades", "Latest transactions"),
      recentTradesAria: safeT(
        t,
        "charts.recentTradesAria",
        "Newest portfolio transactions",
      ),
      recentTradesEmpty: safeT(
        t,
        "charts.recentTradesEmpty",
        "No transactions yet",
      ),
      recentTradesFilterAria: safeT(
        t,
        "charts.recentTradesFilterAria",
        "Filter recent activity: trades or all",
      ),
      recentTradesFilterTrades: safeT(
        t,
        "charts.recentTradesFilterTrades",
        "Trades",
      ),
      recentActivitySourceActuals: safeT(
        t,
        "charts.recentActivitySourceActuals",
        "Actuals",
      ),
      recentActivitySourceLogbook: safeT(
        t,
        "charts.recentActivitySourceLogbook",
        "Activity",
      ),
      recentActivityViewActuals: safeT(
        t,
        "charts.recentActivityViewActuals",
        "All activity",
      ),
      recentActivityViewLogbook: safeT(
        t,
        "charts.recentActivityViewLogbook",
        "Activity",
      ),
      recentActivityOpenAria: (title: string) =>
        formatMessage(
          safeRaw(t, "charts.recentActivityOpenAria", "Open {title}"),
          { title },
        ),
      recentActivityType: (type: string) => {
        const labels: Record<string, string> = {
          buy: safeT(t, "charts.recentActivityTypeBuy", "Buy"),
          sell: safeT(t, "charts.recentActivityTypeSell", "Sell"),
          dividend: safeT(t, "charts.recentActivityTypeDividend", "Dividend"),
          transfer_in: safeT(
            t,
            "charts.recentActivityTypeTransferIn",
            "Transfer in",
          ),
          transfer_out: safeT(
            t,
            "charts.recentActivityTypeTransferOut",
            "Transfer out",
          ),
          fee: safeT(t, "charts.recentActivityTypeFee", "Fee"),
        };
        return labels[type] ?? type.replace(/_/g, " ");
      },
      recentTradeShares: safeT(t, "charts.recentTradeShares", "shares"),
      recentTradeAt: safeT(t, "charts.recentTradeAt", "at"),
      cashflowActualsCta: safeT(t, "charts.cashflowActualsCta", "Open Actuals"),
      cashflowPlanCta: safeT(t, "charts.cashflowPlanCta", "Year plan"),
      /** Category legend: region + equities word ("EU Aktien"). */
      legendUsEquity: safeT(t, "charts.legend.us_equity", "US equities"),
      legendEuEquity: safeT(t, "charts.legend.eu_equity", "EU equities"),
      /** Slice labels — Klassen uses equity; regions stay for Regionen / legacy. */
      sliceLabel: (key: string) => {
        const labels: Record<string, string> = {
          equity: safeT(t, "charts.slices.equity", "Equities"),
          us_equity: safeT(t, "charts.slices.us_equity", "US-listed"),
          eu_equity: safeT(t, "charts.slices.eu_equity", "Europe-listed"),
          etf: safeT(t, "charts.slices.etf", "ETF"),
          fund: safeT(t, "charts.slices.fund", "Funds"),
          bond: safeT(t, "charts.slices.bond", "Bonds"),
          managed: safeT(t, "charts.slices.managed", "Managed"),
          precious_metals: safeT(
            t,
            "charts.slices.precious_metals",
            "Precious metals",
          ),
          bitcoin: safeT(t, "charts.slices.bitcoin", "Bitcoin BTC"),
          xbt: safeT(t, "charts.slices.xbt", "Bitcoin XBT"),
          cash: safeT(t, "charts.slices.cash", "Cash"),
          other: safeT(t, "charts.slices.other", "Other"),
          illiquid: safeT(t, "charts.slices.illiquid", "Illiquid"),
          receivables: safeT(t, "charts.slices.receivables", "Money lent"),
        };
        return labels[key] ?? key.replace(/_/g, " ");
      },
    },
    householdOverview: {
      readyToAssign: safeT(
        t,
        "householdOverview.readyToAssign",
        "Ready to assign",
      ),
      cashLinked: (amount: string) =>
        formatMessage(
          safeRaw(t, "householdOverview.cashLinked", "{amount} cash linked"),
          { amount },
        ),
      fromFleetCash: safeT(
        t,
        "householdOverview.fromFleetCash",
        "From Holdings → Cash",
      ),
    },
  };
}
