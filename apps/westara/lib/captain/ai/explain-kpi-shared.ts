/** Client-safe compute-first Explain blocks — no LLM. */

import type { ExplainMyNumbersContext } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import {
  type MonthWealthChange,
  shouldShowMonthWealthCoverage,
  shouldShowMonthWealthValuta,
} from "@/lib/captain/bridge/bridge-month-wealth-shared";

export type ExplainKpiPartId =
  | "investment"
  | "income"
  | "expense"
  | "valuta"
  | "coverage"
  | "residual"
  | "available"
  | "cashOnHand"
  | "assigned"
  | "dayChange"
  | "dayChangePct"
  | "totalAum"
  | "positions"
  | "uncleared"
  | "matches"
  | "variance"
  | "planned"
  | "count"
  | "consumption"
  | "burn"
  | "savingsRate"
  | "runwayMonths"
  | "gravityPct"
  | "unsettledCash";

export type ExplainKpiPart = {
  id: ExplainKpiPartId;
  amount: number;
  residualKind?: "cash_in" | "new_lots" | "mixed";
};

export type ExplainKpiCitation = {
  kind: "helper" | "period" | "driver";
  id: string;
};

export type ExplainKpiBlock = {
  topic: ExplainMyNumbersContext["topic"];
  /** Headline amount when the title is a money figure */
  value: number | null;
  /** Headline when the title is already text (KPI label, reconcile line) */
  valueText: string | null;
  formulaId:
    | "month-wealth"
    | "month-wealth-rest"
    | "month-wealth-valuta"
    | "month-wealth-valuta-rest"
    | "savings-rate"
    | "cash-runway"
    | "list"
    | null;
  residualKind?: "cash_in" | "new_lots" | "mixed";
  parts: ExplainKpiPart[];
  citations: ExplainKpiCitation[];
  periodLabel: string | null;
};

function monthWealthFromContext(
  context: Extract<ExplainMyNumbersContext, { topic: "month-wealth-change" }>,
): MonthWealthChange {
  return {
    year: context.year,
    month: context.month,
    netWorth: context.netWorth,
    monthDelta: context.monthDelta,
    investmentPnl: context.investmentPnl,
    income: context.income,
    expense: context.expense,
    residual: context.residual,
    residualKind: context.residualKind,
    valuta: context.valuta ?? 0,
    valutaTrades: (context.valutaTrades ?? [])
      .map((label) => {
        const [symbol, date] = label.split(" · ");
        return {
          symbol: (symbol ?? "").trim(),
          date: (date ?? "").trim(),
        };
      })
      .filter((row) => row.symbol),
    coverage: context.coverage ?? 0,
    coverageFrom: context.coverageFrom ?? null,
    coverageTo: context.coverageTo ?? null,
    residualLots: [],
    snapshotStartDate: context.snapshotStart?.slice(0, 10) ?? null,
    snapshotStartAum: null,
    snapshotEndDate: context.snapshotEnd?.slice(0, 10) ?? null,
    snapshotEndAum: null,
    investmentDrivers: context.investmentDrivers,
    investmentRealizedPnl: 0,
  };
}

function periodCitation(year: number, month: number): ExplainKpiCitation {
  return {
    kind: "period",
    id: `${year}-${String(month).padStart(2, "0")}`,
  };
}

export function buildExplainKpiBlock(
  context: ExplainMyNumbersContext,
): ExplainKpiBlock {
  switch (context.topic) {
    case "month-wealth-change": {
      const change = monthWealthFromContext(context);
      const parts: ExplainKpiPart[] = [
        { id: "investment", amount: change.investmentPnl },
        { id: "income", amount: change.income },
        { id: "expense", amount: -change.expense },
      ];
      const showValuta = shouldShowMonthWealthValuta(change);
      const showCoverage = shouldShowMonthWealthCoverage(change);
      if (showValuta) {
        parts.push({ id: "valuta", amount: change.valuta });
      }
      if (showCoverage) {
        parts.push({ id: "coverage", amount: change.coverage });
      }
      if (change.residualKind !== "none") {
        parts.push({
          id: "residual",
          amount: change.residual,
          residualKind: change.residualKind,
        });
      }
      const citations: ExplainKpiCitation[] = [
        { kind: "helper", id: "month-wealth" },
        periodCitation(context.year, context.month),
        ...context.investmentDrivers.map((symbol) => ({
          kind: "driver" as const,
          id: symbol,
        })),
      ];
      if (showValuta) {
        citations.push({ kind: "helper", id: "valuta" });
        for (const label of context.valutaTrades ?? []) {
          const id = label.trim();
          if (id) citations.push({ kind: "driver", id });
        }
      }
      if (showCoverage) {
        citations.push({ kind: "helper", id: "coverage" });
        const from = context.coverageFrom?.trim();
        const to = context.coverageTo?.trim();
        if (from && to) {
          citations.push({ kind: "driver", id: `${from} → ${to}` });
        }
      }
      if (context.snapshotStart) {
        citations.push({
          kind: "driver",
          id: `start ${context.snapshotStart}`,
        });
      }
      if (context.snapshotEnd) {
        citations.push({ kind: "driver", id: `end ${context.snapshotEnd}` });
      }
      for (const label of context.residualLots ?? []) {
        const id = label.trim();
        if (id) citations.push({ kind: "driver", id });
      }
      const showRest = change.residualKind !== "none";
      return {
        topic: "month-wealth-change",
        value: context.monthDelta,
        valueText: null,
        formulaId: showValuta
          ? showRest
            ? "month-wealth-valuta-rest"
            : "month-wealth-valuta"
          : showRest
            ? "month-wealth-rest"
            : "month-wealth",
        residualKind:
          context.residualKind === "none" ? undefined : context.residualKind,
        parts,
        citations,
        periodLabel: periodCitation(context.year, context.month).id,
      };
    }
    case "ready-to-assign": {
      const parts: ExplainKpiPart[] = [
        { id: "available", amount: context.available },
      ];
      if (context.cashOnHand != null) {
        parts.push({ id: "cashOnHand", amount: context.cashOnHand });
      }
      if (context.assigned != null) {
        parts.push({ id: "assigned", amount: context.assigned });
      }
      return {
        topic: "ready-to-assign",
        value: context.available,
        valueText: null,
        formulaId: "list",
        parts,
        citations: [{ kind: "helper", id: "envelope" }],
        periodLabel: context.periodLabel ?? null,
      };
    }
    case "household-kpi":
      return {
        topic: "household-kpi",
        value: null,
        valueText: context.value,
        formulaId: "list",
        parts: [],
        citations: [{ kind: "helper", id: "household-kpi" }],
        periodLabel: context.periodLabel ?? null,
      };
    case "total-aum": {
      const parts: ExplainKpiPart[] = [
        { id: "totalAum", amount: context.totalAum },
      ];
      if (context.positionCount != null) {
        parts.push({ id: "positions", amount: context.positionCount });
      }
      if (
        context.unsettledCashDelta != null &&
        Number.isFinite(context.unsettledCashDelta) &&
        context.unsettledCashDelta !== 0
      ) {
        parts.push({
          id: "unsettledCash",
          amount: context.unsettledCashDelta,
        });
      }
      const citations: ExplainKpiCitation[] = [{ kind: "helper", id: "fleet" }];
      if (
        context.unsettledCashDelta != null &&
        context.unsettledCashDelta !== 0
      ) {
        citations.push({ kind: "helper", id: "pending-settlement" });
        for (const label of context.unsettledTradeLabels ?? []) {
          const id = label.trim();
          if (id) citations.push({ kind: "driver", id });
        }
      }
      return {
        topic: "total-aum",
        value: context.totalAum,
        valueText: null,
        formulaId: "list",
        parts,
        citations,
        periodLabel: null,
      };
    }
    case "day-change": {
      const parts: ExplainKpiPart[] = [
        { id: "dayChange", amount: context.dayChange },
        { id: "dayChangePct", amount: context.dayChangePct },
      ];
      if (context.totalAum != null) {
        parts.push({ id: "totalAum", amount: context.totalAum });
      }
      return {
        topic: "day-change",
        value: context.dayChange,
        valueText: null,
        formulaId: "list",
        parts,
        citations: [{ kind: "helper", id: "day-change" }],
        periodLabel: null,
      };
    }
    case "reconcile-status": {
      const parts: ExplainKpiPart[] =
        context.status.state === "needs_review"
          ? [
              { id: "uncleared", amount: context.status.unclearedCount },
              { id: "matches", amount: context.status.matchPairCount },
            ]
          : [];
      return {
        topic: "reconcile-status",
        value: null,
        valueText: null,
        formulaId: "list",
        parts,
        citations: [{ kind: "helper", id: "reconcile" }],
        periodLabel: context.periodLabel ?? null,
      };
    }
    case "forecast-drift":
      return {
        topic: "forecast-drift",
        value: context.netVariance,
        valueText: context.line,
        formulaId: "list",
        parts: [
          { id: "variance", amount: context.netVariance },
          { id: "planned", amount: context.expensePlanned },
        ],
        citations: [{ kind: "helper", id: "forecast-drift" }],
        periodLabel: context.periodLabel ?? null,
      };
    case "autopilot-apply":
      return {
        topic: "autopilot-apply",
        value: context.count,
        valueText: null,
        formulaId: "list",
        parts: [{ id: "count", amount: context.count }],
        citations: [{ kind: "helper", id: "rules" }],
        periodLabel: context.periodLabel ?? null,
      };
    case "savings-rate":
      return {
        topic: "savings-rate",
        value: context.rate,
        valueText: null,
        formulaId: "savings-rate",
        parts: [
          { id: "income", amount: context.income },
          { id: "consumption", amount: context.consumption },
          { id: "savingsRate", amount: context.rate },
        ],
        citations: [
          { kind: "helper", id: "cfo-pack" },
          { kind: "helper", id: `window-${context.windowDays}d` },
        ],
        periodLabel: context.periodLabel ?? null,
      };
    case "cash-runway":
      return {
        topic: "cash-runway",
        value: context.runwayMonths,
        valueText: null,
        formulaId: "cash-runway",
        parts: [
          { id: "cashOnHand", amount: context.cashOnHand },
          { id: "burn", amount: context.burn },
          ...(context.runwayMonths != null
            ? [{ id: "runwayMonths" as const, amount: context.runwayMonths }]
            : []),
        ],
        citations: [{ kind: "helper", id: "cfo-pack" }],
        periodLabel: context.periodLabel ?? null,
      };
    case "category-gravity":
      return {
        topic: "category-gravity",
        value: context.weightPct,
        valueText: context.categoryLabel?.trim() || context.category,
        formulaId: "list",
        parts: [
          { id: "gravityPct", amount: context.weightPct },
          { id: "variance", amount: context.variance },
        ],
        citations: [
          { kind: "helper", id: "cfo-pack" },
          {
            kind: "driver",
            id: context.categoryLabel?.trim() || context.category,
          },
        ],
        periodLabel: context.periodLabel ?? null,
      };
    default:
      return {
        topic: "household-kpi",
        value: null,
        valueText: null,
        formulaId: null,
        parts: [],
        citations: [],
        periodLabel: null,
      };
  }
}

export function isExplainKpiEmpty(block: ExplainKpiBlock): boolean {
  return (
    block.value == null &&
    (block.valueText == null || block.valueText.trim() === "") &&
    block.parts.length === 0
  );
}
