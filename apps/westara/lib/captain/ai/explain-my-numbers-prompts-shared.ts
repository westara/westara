/** Client-safe “Explain my numbers” prompts — context-aware, plain language. */

import {
  type MonthWealthChange,
  type MonthWealthResidualKind,
  shouldShowMonthWealthCoverage,
  shouldShowMonthWealthValuta,
} from "@/lib/captain/bridge/bridge-month-wealth-shared";
import type { BudgetReconcileStatus } from "@/lib/captain/budget/budget-reconcile-status-shared";
import {
  budgetReconcileStatusLine,
  budgetReconcileStatusReviewCta,
} from "@/lib/captain/budget/budget-reconcile-status-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export type ExplainMyNumbersTopic =
  | "ready-to-assign"
  | "household-kpi"
  | "total-aum"
  | "day-change"
  | "month-wealth-change"
  | "reconcile-status"
  | "forecast-drift"
  | "autopilot-apply"
  | "savings-rate"
  | "cash-runway"
  | "category-gravity";

export type ExplainMyNumbersContext =
  | {
      topic: "ready-to-assign";
      available: number;
      cashOnHand: number | null;
      assigned?: number | null;
      periodLabel?: string | null;
    }
  | {
      topic: "household-kpi";
      highlightId: string;
      label: string;
      value: string;
      periodLabel?: string | null;
    }
  | {
      topic: "total-aum";
      totalAum: number;
      positionCount?: number;
      baseCurrency?: string;
      unsettledCashDelta?: number | null;
      unsettledTradeLabels?: string[];
    }
  | {
      topic: "day-change";
      dayChange: number;
      dayChangePct: number;
      totalAum?: number | null;
    }
  | {
      topic: "month-wealth-change";
      monthDelta: number;
      investmentPnl: number;
      income: number;
      expense: number;
      residual: number;
      residualKind: MonthWealthResidualKind;
      valuta?: number;
      valutaTrades?: string[];
      coverage?: number;
      coverageFrom?: string | null;
      coverageTo?: string | null;
      residualLots?: string[];
      snapshotStart?: string | null;
      snapshotEnd?: string | null;
      investmentDrivers: string[];
      netWorth: number;
      year: number;
      month: number;
    }
  | {
      topic: "reconcile-status";
      status: BudgetReconcileStatus;
      periodLabel?: string | null;
    }
  | {
      topic: "forecast-drift";
      line: string;
      netVariance: number;
      expensePlanned: number;
      periodLabel?: string | null;
    }
  | {
      topic: "autopilot-apply";
      count: number;
      periodLabel?: string | null;
    }
  | {
      topic: "savings-rate";
      rate: number;
      income: number;
      consumption: number;
      windowDays: number;
      periodLabel?: string | null;
    }
  | {
      topic: "cash-runway";
      runwayMonths: number | null;
      cashOnHand: number;
      burn: number;
      periodLabel?: string | null;
    }
  | {
      topic: "category-gravity";
      category: string;
      /** Localized label as shown in the UI (not the raw category key). */
      categoryLabel?: string | null;
      weightPct: number;
      variance: number;
      periodLabel?: string | null;
    };

function formatSnapshotCite(
  date: string | null | undefined,
  aum: number | null | undefined,
): string | null {
  const day = date?.trim().slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  if (aum == null || !Number.isFinite(aum)) return day;
  return `${day} · ${Math.round(aum)}`;
}

export function monthWealthToExplainContext(
  change: MonthWealthChange,
): Extract<ExplainMyNumbersContext, { topic: "month-wealth-change" }> {
  const lots = change.residualLots.map((row) => {
    const kind = row.kind === "opening" ? "opening" : row.kind;
    return `${row.symbol} · ${row.date} · ${kind}`;
  });
  return {
    topic: "month-wealth-change",
    monthDelta: change.monthDelta,
    investmentPnl: change.investmentPnl,
    income: change.income,
    expense: change.expense,
    residual: change.residual,
    residualKind: change.residualKind,
    valuta: change.valuta,
    valutaTrades: change.valutaTrades.map(
      (row) => `${row.symbol} · ${row.date}`,
    ),
    coverage: change.coverage,
    coverageFrom: change.coverageFrom,
    coverageTo: change.coverageTo,
    residualLots: lots,
    snapshotStart: formatSnapshotCite(
      change.snapshotStartDate,
      change.snapshotStartAum,
    ),
    snapshotEnd: formatSnapshotCite(
      change.snapshotEndDate,
      change.snapshotEndAum,
    ),
    investmentDrivers: change.investmentDrivers,
    netWorth: change.netWorth,
    year: change.year,
    month: change.month,
  };
}

function explainPeriodFor(
  periodLabel: string | null | undefined,
  copy: FamilyWealthCopy,
): string {
  if (!periodLabel) return "";
  return formatFamilyWealthMessage(copy.explainPeriodFor, {
    period: periodLabel,
  });
}

function explainPeriodParen(
  periodLabel: string | null | undefined,
  copy: FamilyWealthCopy,
): string {
  if (!periodLabel) return "";
  return formatFamilyWealthMessage(copy.explainPeriodParen, {
    period: periodLabel,
  });
}

function householdKpiExplainLead(
  highlightId: string,
  label: string,
  value: string,
  periodLabel: string | null | undefined,
  copy: FamilyWealthCopy,
): string {
  const period = explainPeriodFor(periodLabel, copy);
  switch (highlightId) {
    case "household-spend":
    case "household-income":
      return formatFamilyWealthMessage(copy.explainHouseholdKpiLead, {
        label: label.toLowerCase(),
        period,
        value,
      });
    case "household-net":
      return formatFamilyWealthMessage(copy.explainHouseholdNetLead, {
        period,
        value,
      });
    case "portfolio-aum":
      return formatFamilyWealthMessage(copy.explainPortfolioAumLead, { value });
    case "portfolio-day":
      return formatFamilyWealthMessage(copy.explainPortfolioDayLead, { value });
    case "portfolio-trend":
      return formatFamilyWealthMessage(copy.explainPortfolioTrendLead, {
        value,
      });
    default:
      return formatFamilyWealthMessage(copy.explainHouseholdKpiLead, {
        label,
        period,
        value,
      });
  }
}

function explainReconcileReviewLine(
  status: BudgetReconcileStatus,
  copy: FamilyWealthCopy,
): string {
  if (status.state !== "needs_review") return "";

  const uncleared =
    status.unclearedCount === 1
      ? formatFamilyWealthMessage(copy.explainReconcileUnclearedSingular, {
          count: status.unclearedCount,
        })
      : formatFamilyWealthMessage(copy.explainReconcileUnclearedPlural, {
          count: status.unclearedCount,
        });

  const matches =
    status.matchPairCount === 1
      ? formatFamilyWealthMessage(copy.explainReconcileMatchSingular, {
          count: status.matchPairCount,
        })
      : formatFamilyWealthMessage(copy.explainReconcileMatchPlural, {
          count: status.matchPairCount,
        });

  return formatFamilyWealthMessage(copy.explainReconcileReview, {
    uncleared,
    matches,
    cta: budgetReconcileStatusReviewCta(status, copy),
  });
}

export function buildExplainMyNumbersPrompt(
  context: ExplainMyNumbersContext,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const instructions = copy.explainMyNumbersInstructions;
  const reporting =
    "baseCurrency" in context && typeof context.baseCurrency === "string"
      ? context.baseCurrency
      : currency;
  const money = (value: number) =>
    formatMoney(value, reporting, true, formatLocale);

  switch (context.topic) {
    case "ready-to-assign": {
      const period = explainPeriodParen(context.periodLabel, copy);
      const cash =
        context.cashOnHand != null
          ? money(context.cashOnHand)
          : copy.explainCashNotLinked;
      const assigned =
        context.assigned != null
          ? money(context.assigned)
          : copy.explainAssignedUnknown;
      return [
        formatFamilyWealthMessage(copy.explainReadyToAssignLead, {
          period,
          amount: money(context.available),
        }),
        formatFamilyWealthMessage(copy.explainReadyToAssignContext, {
          cash,
          assigned,
        }),
        instructions,
      ].join(" ");
    }
    case "household-kpi":
      return [
        householdKpiExplainLead(
          context.highlightId,
          context.label,
          context.value,
          context.periodLabel,
          copy,
        ),
        instructions,
      ].join(" ");
    case "total-aum": {
      const positions =
        context.positionCount != null
          ? context.positionCount === 1
            ? formatFamilyWealthMessage(copy.explainTotalAumPositionsSingular, {
                count: context.positionCount,
              })
            : formatFamilyWealthMessage(copy.explainTotalAumPositionsPlural, {
                count: context.positionCount,
              })
          : "";
      const unsettled =
        context.unsettledCashDelta != null &&
        Number.isFinite(context.unsettledCashDelta) &&
        context.unsettledCashDelta !== 0
          ? formatFamilyWealthMessage(copy.explainTotalAumUnsettled, {
              amount: money(Math.abs(context.unsettledCashDelta)),
            })
          : "";
      return [
        formatFamilyWealthMessage(copy.explainTotalAumLead, {
          currency: reporting,
          amount: money(context.totalAum),
        }),
        positions,
        unsettled,
        instructions,
      ]
        .filter(Boolean)
        .join(" ");
    }
    case "day-change": {
      const pct = `${context.dayChangePct >= 0 ? "+" : ""}${context.dayChangePct.toFixed(2)}%`;
      return [
        formatFamilyWealthMessage(copy.explainDayChangeLead, {
          change: money(context.dayChange),
          pct,
        }),
        context.totalAum != null
          ? formatFamilyWealthMessage(copy.explainDayChangeAum, {
              amount: money(context.totalAum),
            })
          : "",
        instructions,
      ]
        .filter(Boolean)
        .join(" ");
    }
    case "reconcile-status": {
      const line = budgetReconcileStatusLine(context.status, copy);
      const review = explainReconcileReviewLine(context.status, copy);
      const period = explainPeriodFor(context.periodLabel, copy);
      return [
        formatFamilyWealthMessage(copy.explainReconcileLead, {
          period,
          line,
        }) + review,
        instructions,
      ].join(" ");
    }
    case "forecast-drift": {
      const period = explainPeriodParen(context.periodLabel, copy);
      return [
        formatFamilyWealthMessage(copy.explainForecastDriftLead, {
          period,
          line: context.line,
        }),
        formatFamilyWealthMessage(copy.explainForecastDriftContext, {
          variance: money(context.netVariance),
          planned: money(context.expensePlanned),
        }),
        instructions,
      ].join(" ");
    }
    case "autopilot-apply": {
      return [
        formatFamilyWealthMessage(copy.explainAutopilotApplyLead, {
          count: context.count,
        }),
        copy.explainAutopilotApplyBody,
        instructions,
      ].join(" ");
    }
    case "month-wealth-change": {
      const period = `${context.year}-${String(context.month).padStart(2, "0")}`;
      const lots = (context.residualLots ?? []).join(", ");
      const residualLine =
        context.residualKind === "cash_in"
          ? formatFamilyWealthMessage(copy.explainMonthWealthResidualCash, {
              residual: money(context.residual),
            })
          : context.residualKind === "new_lots"
            ? formatFamilyWealthMessage(copy.explainMonthWealthResidualLots, {
                residual: money(context.residual),
                lots: lots || "—",
              })
            : context.residualKind === "mixed"
              ? formatFamilyWealthMessage(
                  copy.explainMonthWealthResidualMixed,
                  {
                    residual: money(context.residual),
                  },
                )
              : "";
      const drivers =
        context.investmentDrivers.length > 0
          ? formatFamilyWealthMessage(copy.explainMonthWealthDrivers, {
              drivers: context.investmentDrivers.join(", "),
            })
          : copy.explainMonthWealthNoDrivers;
      const valutaShown =
        context.valuta != null &&
        Number.isFinite(context.valuta) &&
        shouldShowMonthWealthValuta({
          valuta: context.valuta,
          netWorth: context.netWorth,
        });
      const coverageShown =
        context.coverage != null &&
        Number.isFinite(context.coverage) &&
        shouldShowMonthWealthCoverage({
          coverage: context.coverage,
          netWorth: context.netWorth,
        });
      return [
        formatFamilyWealthMessage(copy.explainMonthWealthLead, {
          period,
          delta: money(context.monthDelta),
        }),
        formatFamilyWealthMessage(copy.explainMonthWealthParts, {
          investment: money(context.investmentPnl),
          income: money(context.income),
          expense: money(context.expense),
        }),
        valutaShown
          ? formatFamilyWealthMessage(copy.explainMonthWealthValuta, {
              valuta: money(context.valuta ?? 0),
              trades: (context.valutaTrades ?? []).join(", ") || "—",
            })
          : "",
        coverageShown
          ? formatFamilyWealthMessage(copy.explainMonthWealthCoverage, {
              coverage: money(context.coverage ?? 0),
              from: context.coverageFrom ?? "—",
              to: context.coverageTo ?? "—",
            })
          : "",
        context.snapshotStart || context.snapshotEnd
          ? formatFamilyWealthMessage(copy.explainMonthWealthSnapshots, {
              start: context.snapshotStart ?? "—",
              end: context.snapshotEnd ?? "—",
            })
          : "",
        residualLine,
        drivers,
        instructions,
      ]
        .filter(Boolean)
        .join(" ");
    }
    default:
      return instructions;
  }
}
