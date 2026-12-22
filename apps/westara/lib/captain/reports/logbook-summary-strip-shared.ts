/**
 * Depotumsätze summary: cash deployed / proceeds / dividends — not net P&L,
 * and not a cross-ticker share count.
 */

import type {
  LogbookFilterTotals,
  LogbookQuantityUnit,
  LogbookTypeTotals,
} from "@/lib/captain/reports/logbook-quantity-shared";

export type LogbookTypeCashFlow = {
  investedEur: number;
  proceedsEur: number;
  dividendsEur: number;
  /** Signed: a card or overdraft opening is negative (S2-2). */
  openingEur: number;
  transferInEur: number;
  transferOutEur: number;
  feeEur: number;
  buyCount: number;
  sellCount: number;
  dividendCount: number;
};

export type LogbookSummaryHeadlineKind = "invested" | "proceeds" | "dividends";

/** Ignore noise; a 6× sell/buy gap on a household book is the signal. */
export const LOGBOOK_INCOMPLETE_CASH_FLOW_MIN_GAP_EUR = 25_000;
export const LOGBOOK_INCOMPLETE_CASH_FLOW_MULTIPLE = 2;

function typeRow(
  byType: readonly LogbookTypeTotals[],
  transactionType: string,
): LogbookTypeTotals | undefined {
  return byType.find((row) => row.transactionType === transactionType);
}

function absAmount(row: LogbookTypeTotals | undefined): number {
  const value = row?.totalAmountEur ?? 0;
  return Number.isFinite(value) ? Math.abs(value) : 0;
}

function signedAmount(row: LogbookTypeTotals | undefined): number {
  const value = row?.totalAmountEur ?? 0;
  return Number.isFinite(value) ? value : 0;
}

export function logbookTypeCashFlow(
  byType: readonly LogbookTypeTotals[],
): LogbookTypeCashFlow {
  const buy = typeRow(byType, "buy");
  const sell = typeRow(byType, "sell");
  const dividend = typeRow(byType, "dividend");
  const opening = typeRow(byType, "opening_balance");
  const transferIn = typeRow(byType, "transfer_in");
  const transferOut = typeRow(byType, "transfer_out");
  const fee = typeRow(byType, "fee");
  return {
    investedEur: absAmount(buy),
    proceedsEur: absAmount(sell),
    dividendsEur: absAmount(dividend),
    openingEur: signedAmount(opening),
    transferInEur: absAmount(transferIn),
    transferOutEur: absAmount(transferOut),
    feeEur: absAmount(fee),
    buyCount: buy?.count ?? 0,
    sellCount: sell?.count ?? 0,
    dividendCount: dividend?.count ?? 0,
  };
}

/** Headline trio — omit a leg that is not in the current filter. */
export function logbookSummaryHeadlineParts(
  flow: LogbookTypeCashFlow,
): LogbookSummaryHeadlineKind[] {
  const parts: LogbookSummaryHeadlineKind[] = [];
  if (flow.buyCount > 0 || flow.investedEur > 0) parts.push("invested");
  if (flow.sellCount > 0 || flow.proceedsEur > 0) parts.push("proceeds");
  if (flow.dividendCount > 0 || flow.dividendsEur > 0) parts.push("dividends");
  return parts;
}

export function logbookSummaryHeadlineAmount(
  flow: LogbookTypeCashFlow,
  kind: LogbookSummaryHeadlineKind,
): number {
  switch (kind) {
    case "invested":
      return flow.investedEur;
    case "proceeds":
      return flow.proceedsEur;
    case "dividends":
      return flow.dividendsEur;
  }
}

/**
 * Cross-ticker share sums are not a quantity. Cash and bitcoin totals are
 * one unit of measure. A single ticker is a comparable lot count.
 */
export function logbookFilterQuantityIsComparable(
  totals: Pick<LogbookFilterTotals, "quantityUnit" | "bySymbol">,
): boolean {
  return logbookQuantityUnitIsComparable(
    totals.quantityUnit,
    totals.bySymbol.length,
  );
}

export function logbookQuantityUnitIsComparable(
  quantityUnit: LogbookQuantityUnit,
  symbolCount: number,
): boolean {
  if (quantityUnit === "mixed" || quantityUnit === "none") return false;
  if (quantityUnit === "cash" || quantityUnit === "bitcoin") return true;
  return symbolCount <= 1;
}

/**
 * Signed filter net is cash-flow, not P&L. Only safe as a single figure
 * when every typed amount in the filter points the same way.
 */
export function logbookFilterNetCashFlowIsHeadlineSafe(
  byType: readonly LogbookTypeTotals[],
): boolean {
  const flow = logbookTypeCashFlow(byType);
  // A negative opening (card balance, overdraft) is money owed, not inflow.
  const inflow =
    flow.proceedsEur +
    flow.dividendsEur +
    flow.transferInEur +
    Math.max(flow.openingEur, 0);
  const outflow =
    flow.investedEur +
    flow.transferOutEur +
    flow.feeEur +
    Math.max(-flow.openingEur, 0);
  return inflow === 0 || outflow === 0;
}

/**
 * Sells ≫ buys + openings on an unscoped tape usually means missing lots
 * (CSV window, closed-only import) — not a winning year. Year / type filters
 * skip the hint (sells of older lots are expected).
 */
export function logbookCashFlowLooksIncomplete(input: {
  cashFlow: LogbookTypeCashFlow;
  yearFilterActive: boolean;
  typeFilterActive: boolean;
}): boolean {
  if (input.yearFilterActive || input.typeFilterActive) return false;
  const { investedEur, proceedsEur, openingEur, transferInEur } =
    input.cashFlow;
  // A negative opening is debt, not a cost basis for later sells.
  const basis = investedEur + Math.max(openingEur, 0) + transferInEur;
  if (proceedsEur < LOGBOOK_INCOMPLETE_CASH_FLOW_MIN_GAP_EUR) return false;
  if (basis < 1) return true;
  return (
    proceedsEur >= basis * LOGBOOK_INCOMPLETE_CASH_FLOW_MULTIPLE &&
    proceedsEur - basis >= LOGBOOK_INCOMPLETE_CASH_FLOW_MIN_GAP_EUR
  );
}
