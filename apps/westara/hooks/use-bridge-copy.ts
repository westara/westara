"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

import { buildBridgeChartsCopy } from "@/hooks/use-bridge-charts-copy";
import { safeRaw, safeT } from "@/hooks/use-bridge-copy-safe";
import {
  bridgeDayDriversCopyTemplates,
  formatBridgeDayDriverOpenAria,
  formatBridgeDayDriversAria,
  formatBridgeDayDriversOne,
  formatBridgeDayDriversTwo,
} from "@/lib/captain/bridge/bridge-day-drivers-copy-shared";
import { type CaptainLocale, isCaptainLocale } from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

export function useBridgeCopy() {
  const t = useTranslations("bridge");
  const localeRaw = useLocale();
  const locale: CaptainLocale = isCaptainLocale(localeRaw) ? localeRaw : "en";
  const dayDriverFallbacks = bridgeDayDriversCopyTemplates(locale);

  return useMemo(
    () => ({
      kpi: {
        /**
         * Short KPI title (“Total” / “Gesamt”).
         * Callable for call-site compatibility (`totalAum()` / `totalAum(currency)`);
         * currency is ignored. Do not change to a bare string — Turbopack HMR
         * mixed string + call-site and crashed Overview.
         */
        totalAum: (_currency?: string) => safeT(t, "kpi.totalAum", "Total"),
        /** Short label above the gold total (“Vermögen” / “Wealth”). */
        wealthLabel: safeT(t, "kpi.wealthLabel", "Wealth"),
        /** Same short whisper as Konten when a rate is missing. No trailing period. */
        fxMissing: safeT(t, "kpi.fxMissing", "Rate missing"),
        /** One line: how many homes, holdings, and loans were left out. */
        fxMissingCount: (count: number) => {
          const safeCount =
            Number.isFinite(count) && count > 0 ? Math.trunc(count) : 1;
          const fallback = `Rate missing for ${safeCount}`;
          if (typeof t.has === "function" && !t.has("kpi.fxMissingCount")) {
            return fallback;
          }
          try {
            const value = t("kpi.fxMissingCount", { count: safeCount });
            return typeof value === "string" && value.length > 0
              ? value
              : fallback;
          } catch {
            return fallback;
          }
        },
        hideAmount: safeT(t, "kpi.hideAmount", "Hide amounts"),
        showAmount: safeT(t, "kpi.showAmount", "Show amounts"),
        today: safeT(t, "kpi.today", "Today"),
        accountsTitle: safeT(t, "kpi.accountsTitle", "Accounts"),
        accountsAll: safeT(t, "kpi.accountsAll", "All"),
        accountsNet: safeT(t, "kpi.accountsNet", "Net"),
        accountsCash: safeT(t, "kpi.accountsCash", "Cash"),
        accountsObligations: safeT(t, "kpi.accountsObligations", "Financing"),
        /** Short mix-bar line. Loans on this card sit outside a Sachwert. */
        accountsObligationsHint: safeT(
          t,
          "kpi.accountsObligationsHint",
          "Not in an illiquid asset",
        ),
        /** Title infotip: why these loans are their own line. */
        accountsObligationsHelp: safeT(
          t,
          "kpi.accountsObligationsHelp",
          "Not inside an illiquid asset. These loans reduce net as their own line. A balance already inside a home or vehicle counts only there.",
        ),
        /** Finanzierung sheet — Restschuld that is not inside a Sachwert. */
        financingLoanLead: safeT(
          t,
          "kpi.financingLoanLead",
          "Remaining principal outside an asset",
        ),
        financingLoanHelp: safeT(
          t,
          "kpi.financingLoanHelp",
          "How this financing counts",
        ),
        financingLoanHelpAria: safeT(
          t,
          "kpi.financingLoanHelpAria",
          "Open help for financing",
        ),
        /** Sachwerte loan sheet — the row is your value minus Restschuld. */
        illiquidLoanLead: safeT(
          t,
          "kpi.illiquidLoanLead",
          "Your value minus the remaining principal",
        ),
        illiquidLoanYourValue: safeT(
          t,
          "kpi.illiquidLoanYourValue",
          "Your value",
        ),
        illiquidLoanRemaining: safeT(
          t,
          "kpi.illiquidLoanRemaining",
          "Remaining principal",
        ),
        illiquidLoanNet: safeT(t, "kpi.illiquidLoanNet", "Net"),
        illiquidLoanMore: (amount: string) =>
          formatMessage(safeRaw(t, "kpi.illiquidLoanMore", "Other {amount}"), {
            amount,
          }),
        illiquidLoanPayment: (name: string) =>
          formatMessage(safeRaw(t, "kpi.illiquidLoanPayment", "from {name}"), {
            name,
          }),
        illiquidLoanPaused: safeT(t, "kpi.illiquidLoanPaused", "Paused"),
        illiquidLoanContract: safeT(t, "kpi.illiquidLoanContract", "Contract"),
        illiquidLoanContracts: safeT(
          t,
          "kpi.illiquidLoanContracts",
          "Contracts",
        ),
        illiquidLoanRule: safeT(t, "kpi.illiquidLoanRule", "Rule"),
        illiquidLoanRules: safeT(t, "kpi.illiquidLoanRules", "Rules"),
        illiquidLoanOpenContracts: safeT(
          t,
          "kpi.illiquidLoanOpenContracts",
          "Contracts",
        ),
        illiquidLoanOpenRules: safeT(t, "kpi.illiquidLoanOpenRules", "Rules"),
        illiquidLoanAria: safeT(t, "kpi.illiquidLoanAria", "Loan"),
        illiquidLoanHelp: safeT(
          t,
          "kpi.illiquidLoanHelp",
          "How this loan counts",
        ),
        illiquidLoanHelpAria: safeT(
          t,
          "kpi.illiquidLoanHelpAria",
          "Open help for the linked loan",
        ),
        illiquidLoanCadence: (cadence: string) => {
          if (cadence === "weekly") {
            return safeT(t, "kpi.illiquidLoanCadenceWeekly", "/ week");
          }
          if (cadence === "quarterly") {
            return safeT(t, "kpi.illiquidLoanCadenceQuarterly", "/ quarter");
          }
          if (cadence === "yearly") {
            return safeT(t, "kpi.illiquidLoanCadenceYearly", "/ year");
          }
          if (cadence === "monthly") {
            return safeT(t, "kpi.illiquidLoanCadenceMonthly", "/ month");
          }
          return "";
        },
        accountsInvestments: safeT(t, "kpi.accountsInvestments", "Investments"),
        accountsCountOne: (count: number) =>
          formatMessage(safeRaw(t, "kpi.accountsCountOne", "{count} account"), {
            count,
          }),
        accountsCountMany: (count: number) =>
          formatMessage(
            safeRaw(t, "kpi.accountsCountMany", "{count} accounts"),
            { count },
          ),
        netWorth: safeT(t, "kpi.netWorth", "Net worth"),
        todayWhisper: (amount: string) =>
          formatMessage(safeRaw(t, "kpi.todayWhisper", "Today {amount}"), {
            amount,
          }),
        dayChange: safeT(t, "kpi.dayChange", "Day"),
        unrealizedPnl: safeT(t, "kpi.unrealizedPnl", "Unrealized"),
        unrealizedPnlUnknown: safeT(
          t,
          "kpi.unrealizedPnlUnknown",
          "Cost basis needed",
        ),
        unrealizedVsCost: (pct: string) =>
          formatMessage(
            safeRaw(t, "kpi.unrealizedVsCost", "{pct} vs cost basis"),
            { pct },
          ),
        unrealizedAria: safeT(
          t,
          "kpi.unrealizedAria",
          "Open unrealized P&L in Holdings",
        ),
        realized: safeT(t, "kpi.realized", "Realized"),
        /** Title carries the calendar year (e.g. Realisiert 2026). */
        realizedYear: (year: number | string) =>
          formatMessage(safeRaw(t, "kpi.realizedYear", "Realized {year}"), {
            year,
          }),
        /** Primary value is YTD net for that year — show % only under the amount. */
        realizedYtdHint: (pct?: string | null) => {
          if (pct != null && pct.length > 0) {
            return formatMessage(
              safeRaw(t, "kpi.realizedYtdHintWithPct", "{pct}"),
              { pct },
            );
          }
          return safeT(t, "kpi.realizedYtdHint", "YTD");
        },
        realizedEmpty: safeT(t, "kpi.realizedEmpty", "No sells yet"),
        realizedAllTimeLabel: safeT(t, "kpi.realizedAllTimeLabel", "All-time"),
        realizedAria: safeT(t, "kpi.realizedAria", "Open realized report"),
        totalAumAria: safeT(t, "kpi.totalAumAria", "Open Holdings"),
        dayChangeAria: safeT(
          t,
          "kpi.dayChangeAria",
          "Open day change in Holdings",
        ),
        equitiesAria: safeT(t, "kpi.equitiesAria", "Open equities in Holdings"),
        cashAria: safeT(t, "kpi.cashAria", "Open cash in Holdings"),
        btcAria: safeT(t, "kpi.btcAria", "Open Bitcoin in Holdings"),
        equities: safeT(t, "kpi.equities", "Investments"),
        cash: safeT(t, "kpi.cash", "Cash"),
        btc: safeT(t, "kpi.btc", "Bitcoin BTC"),
        xbt: safeT(t, "kpi.xbt", "Bitcoin XBT"),
        bitcoin: safeT(t, "kpi.bitcoin", "Bitcoin"),
        pctOfAum: (pct: string) =>
          formatMessage(safeRaw(t, "kpi.pctOfAum", "{pct}\u00a0% of AUM"), {
            pct,
          }),
        cashPctAsOf: (pct: string, date: string) =>
          formatMessage(
            safeRaw(t, "kpi.cashPctAsOf", "{pct}\u00a0% weight · as of {date}"),
            { pct, date },
          ),
        cashAsOf: (date: string) =>
          formatMessage(safeRaw(t, "kpi.cashAsOf", "As of {date}"), { date }),
        unsettledCashBuy: (amount: string) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.unsettledCashBuy",
              "Cash still includes {amount} of trades not yet booked",
            ),
            { amount },
          ),
        cashSnapshotMove: (name: string, amount: string) =>
          formatMessage(safeRaw(t, "kpi.cashSnapshotMove", "{name} {amount}"), {
            name,
            amount,
          }),
        cashSnapshotMoveReserved: (
          name: string,
          amount: string,
          reserved: string,
        ) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.cashSnapshotMoveReserved",
              "{name} {amount} · {reserved} reserved for an open order",
            ),
            { name, amount, reserved },
          ),
        unsettledCashSell: (amount: string) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.unsettledCashSell",
              "Sales {amount} not yet booked to cash",
            ),
            { amount },
          ),
        unsettledCashNet: (amount: string) =>
          formatMessage(
            safeRaw(t, "kpi.unsettledCashNet", "Unsettled trades · {amount}"),
            { amount },
          ),
        bookedSaleStillHeld: (symbol: string, amount: string) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.bookedSaleStillHeld",
              "Sale {symbol} {amount} is already in cash, the depot trade is still missing",
            ),
            { symbol, amount },
          ),
        bookedSalesStillHeld: (amount: string) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.bookedSalesStillHeld",
              "Sales {amount} are already in cash, depot trades are still missing",
            ),
            { amount },
          ),
        btcWeight: safeT(t, "kpi.btcWeight", "BTC weight"),
        btcWeightHint: safeT(
          t,
          "kpi.btcWeightHint",
          "BTC market value ÷ total AUM",
        ),
        pctWeight: (pct: string) =>
          formatMessage(safeRaw(t, "kpi.pctWeight", "{pct}\u00a0% weight"), {
            pct,
          }),
        treasurySparkUp: safeT(t, "kpi.treasurySparkUp", "growing"),
        treasurySparkDown: safeT(t, "kpi.treasurySparkDown", "down"),
        treasurySparkSteady: safeT(t, "kpi.treasurySparkSteady", "steady"),
        treasurySparkAria: (label: string, direction: string) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.treasurySparkAria",
              "{label}, 30 days, {direction}",
            ),
            { label, direction },
          ),
        dayDriversOne: (symbol: string) => {
          const template = safeRaw(
            t,
            "kpi.dayDriversOne",
            dayDriverFallbacks.dayDriversOne,
          );
          // If catalog missing, pure shared formatter keeps DE/EN correct.
          if (template === dayDriverFallbacks.dayDriversOne) {
            return formatBridgeDayDriversOne(locale, symbol);
          }
          return formatMessage(template, { symbol });
        },
        dayDriversTwo: (a: string, b: string) => {
          const template = safeRaw(
            t,
            "kpi.dayDriversTwo",
            dayDriverFallbacks.dayDriversTwo,
          );
          if (template === dayDriverFallbacks.dayDriversTwo) {
            return formatBridgeDayDriversTwo(locale, a, b);
          }
          return formatMessage(template, { a, b });
        },
        dayDriversAria: (line: string) => {
          const template = safeRaw(
            t,
            "kpi.dayDriversAria",
            dayDriverFallbacks.dayDriversAria,
          );
          if (template === dayDriverFallbacks.dayDriversAria) {
            return formatBridgeDayDriversAria(locale, line);
          }
          return formatMessage(template, { line });
        },
        dayDriverOpenAria: (symbol: string) =>
          formatBridgeDayDriverOpenAria(locale, symbol),
        monthThis: (amount: string) =>
          formatMessage(safeRaw(t, "kpi.monthThis", "This month {amount}"), {
            amount,
          }),
        monthInvestment: (amount: string) =>
          formatMessage(safeRaw(t, "kpi.monthInvestment", "Markets {amount}"), {
            amount,
          }),
        monthIncome: (amount: string) =>
          formatMessage(safeRaw(t, "kpi.monthIncome", "Income {amount}"), {
            amount,
          }),
        monthExpense: (amount: string) =>
          formatMessage(safeRaw(t, "kpi.monthExpense", "Spend {amount}"), {
            amount,
          }),
        monthResidualCash: (amount: string) =>
          formatMessage(
            safeRaw(t, "kpi.monthResidualCash", "Cash in {amount}"),
            { amount },
          ),
        monthResidualMixed: (amount: string) =>
          formatMessage(
            safeRaw(t, "kpi.monthResidualMixed", "Other {amount}"),
            { amount },
          ),
        monthSectionTitle: safeT(t, "kpi.monthSectionTitle", "Wealth change"),
        monthSectionTitleWithMonth: (month: string) =>
          formatMessage(
            safeRaw(t, "kpi.monthSectionTitleWithMonth", "{title} · {month}"),
            {
              title: safeT(t, "kpi.monthSectionTitle", "Wealth change"),
              month,
            },
          ),
        monthPeriodThis: safeT(t, "kpi.monthPeriodThis", "This month"),
        monthPeriodLast: safeT(t, "kpi.monthPeriodLast", "Last month"),
        monthPeriodAria: safeT(
          t,
          "kpi.monthPeriodAria",
          "Wealth change period: this month or last month",
        ),
        monthSectionSubtitle: safeT(
          t,
          "kpi.monthSectionSubtitle",
          "How wealth moved",
        ),
        monthFormula: safeT(t, "kpi.monthFormula", "Markets + income − spend"),
        monthWaterfallAria: (parts: string) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.monthWaterfallAria",
              "This month's drivers: {parts}",
            ),
            { parts },
          ),
        monthFormulaWithRest: (rest: string) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.monthFormulaWithRest",
              "Markets + income − spend + {rest}",
            ),
            { rest },
          ),
        monthFormulaWithValuta: (valuta: string) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.monthFormulaWithValuta",
              "Markets + income − spend + {valuta}",
            ),
            { valuta },
          ),
        monthFormulaWithValutaAndRest: (valuta: string, rest: string) =>
          formatMessage(
            safeRaw(
              t,
              "kpi.monthFormulaWithValutaAndRest",
              "Markets + income − spend + {valuta} + {rest}",
            ),
            { valuta, rest },
          ),
        monthInvestmentSold: (amount: string) =>
          formatMessage(
            safeRaw(t, "kpi.monthInvestmentSold", "of which sold {amount}"),
            { amount },
          ),
        monthDelta: safeT(t, "kpi.monthDelta", "Change"),
        monthInvestmentLabel: safeT(t, "kpi.monthInvestmentLabel", "Markets"),
        monthIncomeLabel: safeT(t, "kpi.monthIncomeLabel", "Income"),
        monthExpenseLabel: safeT(t, "kpi.monthExpenseLabel", "Spend"),
        monthCashNetLabel: safeT(t, "kpi.monthCashNetLabel", "Cash net"),
        monthValutaLabel: safeT(t, "kpi.monthValutaLabel", "Settlement"),
        monthValutaAria: safeT(t, "kpi.monthValutaAria", "Open logbook"),
        monthHelpValuta: safeT(
          t,
          "kpi.monthHelpValuta",
          "Giro booking for buys or sells from last month",
        ),
        monthHelpValutaOne: (symbol: string) =>
          formatMessage(
            safeRaw(t, "kpi.monthHelpValutaOne", "Last month · {symbol}"),
            { symbol },
          ),
        monthHelpValutaTwo: (a: string, b: string) =>
          formatMessage(
            safeRaw(t, "kpi.monthHelpValutaTwo", "Last month · {a} · {b}"),
            { a, b },
          ),
        monthCoverageLabel: safeT(t, "kpi.monthCoverageLabel", "Holdings"),
        monthCoverageAria: safeT(t, "kpi.monthCoverageAria", "Open holdings"),
        monthHelpCoverage: safeT(
          t,
          "kpi.monthHelpCoverage",
          "Positions the start snapshot did not have",
        ),
        monthHelpCoverageRange: (from: string, to: string) =>
          formatMessage(
            safeRaw(t, "kpi.monthHelpCoverageRange", "{from} → {to}"),
            { from, to },
          ),
        monthHelpResidualLotsOne: (symbol: string) =>
          formatMessage(
            safeRaw(t, "kpi.monthHelpResidualLotsOne", "New lots · {symbol}"),
            { symbol },
          ),
        monthHelpResidualLotsTwo: (a: string, b: string) =>
          formatMessage(
            safeRaw(t, "kpi.monthHelpResidualLotsTwo", "New lots · {a} · {b}"),
            { a, b },
          ),
        monthResidualLabel: safeT(t, "kpi.monthResidualLabel", "Rest"),
        monthResidualCashLabel: safeT(t, "kpi.monthResidualCashLabel", "Cash"),
        monthResidualLotsLabel: safeT(
          t,
          "kpi.monthResidualLotsLabel",
          "New lots",
        ),
        monthResidualMixedLabel: safeT(
          t,
          "kpi.monthResidualMixedLabel",
          "Other",
        ),
        monthHelpResidualCash: safeT(
          t,
          "kpi.monthHelpResidualCash",
          "Accounts that marks and Actuals do not explain",
        ),
        monthHelpResidualLots: safeT(
          t,
          "kpi.monthHelpResidualLots",
          "New lots that marks do not explain",
        ),
        monthHelpResidualMixed: safeT(
          t,
          "kpi.monthHelpResidualMixed",
          "Remainder that the other parts do not cover",
        ),
        monthIncomeSpendAria: safeT(
          t,
          "kpi.monthIncomeSpendAria",
          "Open Actuals",
        ),
        monthWhyMarkets: safeT(t, "kpi.monthWhyMarkets", "Mostly markets"),
        monthWhyCash: safeT(t, "kpi.monthWhyCash", "Mostly accounts"),
        monthWhyLots: safeT(t, "kpi.monthWhyLots", "Mostly new lots"),
        monthWhyIncome: safeT(t, "kpi.monthWhyIncome", "Mostly income"),
        monthWhySpend: safeT(t, "kpi.monthWhySpend", "Mostly spend"),
        monthWhyValuta: safeT(t, "kpi.monthWhyValuta", "Mostly settlement"),
        monthWhyCoverage: safeT(t, "kpi.monthWhyCoverage", "Mostly holdings"),
        monthWhyMixed: safeT(t, "kpi.monthWhyMixed", "Several moving parts"),
      },
      bar: {
        kpiToday: safeT(t, "bar.kpiToday", "Today"),
        kpiAum: safeT(t, "bar.kpiAum", "AUM"),
        kpiAllocation: safeT(t, "bar.kpiAllocation", "Allocation"),
        kpiBtc: safeT(t, "bar.kpiBtc", "BTC"),
        ariaFamilySummary: safeT(
          t,
          "bar.ariaFamilySummary",
          "Family wealth summary",
        ),
        ariaPortfolioSummary: safeT(
          t,
          "bar.ariaPortfolioSummary",
          "Portfolio summary",
        ),
        refreshRefreshing: safeT(
          t,
          "bar.refreshRefreshing",
          "Refreshing prices and accounts…",
        ),
        refreshBookHolenHint: safeT(
          t,
          "bar.refreshBookHolenHint",
          "Prices, exchange rates, bank accounts, and brokerages (eToro, IBKR, and others)",
        ),
        refreshBookHolenHintNoIbkr: safeT(
          t,
          "bar.refreshBookHolenHintNoIbkr",
          "Prices, exchange rates, bank accounts, and brokerages (eToro and others)",
        ),
        refreshWithDetail: (detail: string) =>
          formatMessage(
            safeRaw(
              t,
              "bar.refreshWithDetail",
              "Refresh prices and accounts. {detail}",
            ),
            { detail },
          ),
        markedFlash: safeT(t, "bar.markedFlash", "Prices and accounts updated"),
        needsFeedBadge: (count: number) =>
          formatMessage(safeRaw(t, "bar.needsFeedBadge", "{count} unpriced"), {
            count,
          }),
        reviewNeedsFeed: safeT(t, "bar.reviewNeedsFeed", "Review in Holdings"),
        showUnpricedOnly: safeT(t, "bar.showUnpricedOnly", "Show only these"),
        allocationLineTemplate: safeRaw(
          t,
          "bar.allocationLine",
          "{equities} Investments · {cash} {cashLabel} · {btc} Bitcoin",
        ),
      },
      ...buildBridgeChartsCopy(t),
    }),
    [t, locale, dayDriverFallbacks],
  );
}

export type BridgeCopy = ReturnType<typeof useBridgeCopy>;
