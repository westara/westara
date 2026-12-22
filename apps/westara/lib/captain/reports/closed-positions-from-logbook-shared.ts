import { isBtcWatchNonRealizingExit } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import type { LogbookPositionEvent } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import {
  applyFifoDecreaseWithBasis,
  applyFifoIncrease,
  applyFifoStockSplit,
  type CostBasisMethod,
  type FifoPosition,
  ledgerEventSortKey,
  normalizeCostBasisMethod,
  POSITION_QTY_EPSILON,
  unitCostBaseForIncrease,
} from "@/lib/captain/ledger";
import {
  applyStockSplitToPosition,
  normalizeLedgerEventsForReplay,
  parseStockSplitNotes,
} from "@/lib/captain/ledger/stock-split-shared";
import { transactionQuantityDelta } from "@/lib/captain/reports/logbook-shared";

export type ClosedRoundEvent = LogbookPositionEvent & {
  tax?: number;
  taxBase?: number | null;
  feeBase?: number | null;
};

export type ComputedClosedRound = {
  openDate: string;
  closeDate: string;
  sharesTotal: number;
  costBasisEur: number;
  grossProceedsEur: number;
  feesTotal: number;
  tradeTaxTotal: number;
  dividendsGrossEur: number;
  dividendTaxTotal: number;
  avgCostPerShare: number | null;
  avgSellPricePerShare: number | null;
  pnlPerShare: number | null;
  grossPnlEur: number;
  grossPnlPct: number | null;
  dividendsNetEur: number;
  dividendYieldPct: number | null;
  netPnlEur: number;
  holdingDays: number | null;
  roundIndex: number;
};

type Accumulators = {
  openDate: string | null;
  sharesSold: number;
  costBasisEur: number;
  grossProceedsEur: number;
  feesTotal: number;
  sellFeesTotal: number;
  tradeTaxTotal: number;
  sellTaxTotal: number;
  dividendsGrossEur: number;
  dividendTaxTotal: number;
  roundIndex: number;
};

function emptyAccumulators(roundIndex: number): Accumulators {
  return {
    openDate: null,
    sharesSold: 0,
    costBasisEur: 0,
    grossProceedsEur: 0,
    feesTotal: 0,
    sellFeesTotal: 0,
    tradeTaxTotal: 0,
    sellTaxTotal: 0,
    dividendsGrossEur: 0,
    dividendTaxTotal: 0,
    roundIndex,
  };
}

function holdingDaysBetween(
  openDate: string,
  closeDate: string,
): number | null {
  const open = Date.parse(openDate);
  const close = Date.parse(closeDate);
  if (!Number.isFinite(open) || !Number.isFinite(close)) return null;
  const days = Math.round((close - open) / 86_400_000);
  return days >= 0 ? days : null;
}

function finalizeRound(
  acc: Accumulators,
  closeDate: string,
): ComputedClosedRound {
  const sharesTotal = acc.sharesSold;
  const costBasisEur = acc.costBasisEur;
  const grossProceedsEur = acc.grossProceedsEur;
  const grossPnlEur = grossProceedsEur - costBasisEur;
  const dividendsNetEur = acc.dividendsGrossEur - acc.dividendTaxTotal;
  const netPnlEur =
    grossPnlEur - acc.sellFeesTotal - acc.sellTaxTotal + dividendsNetEur;

  const avgCostPerShare = sharesTotal > 0 ? costBasisEur / sharesTotal : null;
  const avgSellPricePerShare =
    sharesTotal > 0 ? grossProceedsEur / sharesTotal : null;
  const pnlPerShare =
    avgCostPerShare != null && avgSellPricePerShare != null
      ? avgSellPricePerShare - avgCostPerShare
      : null;
  const grossPnlPct =
    costBasisEur > 0 ? (grossPnlEur / costBasisEur) * 100 : null;
  const dividendYieldPct =
    costBasisEur > 0 ? (dividendsNetEur / costBasisEur) * 100 : null;

  return {
    openDate: acc.openDate ?? closeDate,
    closeDate,
    sharesTotal,
    costBasisEur,
    grossProceedsEur,
    feesTotal: acc.feesTotal,
    tradeTaxTotal: acc.tradeTaxTotal,
    dividendsGrossEur: acc.dividendsGrossEur,
    dividendTaxTotal: acc.dividendTaxTotal,
    avgCostPerShare,
    avgSellPricePerShare,
    pnlPerShare,
    grossPnlEur,
    grossPnlPct,
    dividendsNetEur,
    dividendYieldPct,
    netPnlEur,
    holdingDays: holdingDaysBetween(acc.openDate ?? closeDate, closeDate),
    roundIndex: acc.roundIndex,
  };
}

/**
 * Base-currency buy cost. Prefer amountEur (+ fee) — never native `price`,
 * which is trade currency and would corrupt EUR P&L for USD (etc.) names.
 */
function buyCostBaseEur(
  event: ClosedRoundEvent,
  absQty: number,
): number | null {
  const unitBase = unitCostBaseForIncrease(event, absQty);
  if (unitBase != null && Number.isFinite(unitBase)) {
    return absQty * unitBase;
  }
  if (Number.isFinite(event.amountEur)) {
    const fee = event.feeBase ?? event.fee ?? 0;
    return Math.abs(event.amountEur) + fee;
  }
  return null;
}

function sellProceeds(
  event: ClosedRoundEvent,
  absQty: number,
  sellQty: number,
): { proceeds: number; sellFee: number; sellTax: number } {
  // Base-currency exit costs (feeBase/taxBase); fall back to fee/tax for EUR books.
  const fee = event.feeBase ?? event.fee ?? 0;
  const tax = event.taxBase ?? event.tax ?? 0;
  const proceeds =
    Math.abs(event.amountEur) * (absQty > 0 ? sellQty / absQty : 0);
  const sellFee = absQty > 0 ? fee * (sellQty / absQty) : 0;
  const sellTax = absQty > 0 ? tax * (sellQty / absQty) : 0;
  return { proceeds, sellFee, sellTax };
}

function applyDividend(
  acc: Accumulators,
  openQty: number,
  event: ClosedRoundEvent,
): Accumulators {
  if (!acc.openDate || openQty <= POSITION_QTY_EPSILON) return acc;
  if (event.transactionDate < acc.openDate) return acc;

  const gross = Math.abs(event.amountEur);
  const tax = event.taxBase ?? event.tax ?? 0;
  return {
    ...acc,
    dividendsGrossEur: acc.dividendsGrossEur + gross,
    dividendTaxTotal: acc.dividendTaxTotal + tax,
  };
}

type AverageState = {
  qty: number;
  avgCost: number | null;
  acc: Accumulators;
};

function computeClosedRoundsAverage(
  events: ClosedRoundEvent[],
): ComputedClosedRound[] {
  const sorted = normalizeLedgerEventsForReplay(events).sort((a, b) =>
    ledgerEventSortKey(a).localeCompare(ledgerEventSortKey(b)),
  );

  const closed: ComputedClosedRound[] = [];
  let state: AverageState = {
    qty: 0,
    avgCost: null,
    acc: emptyAccumulators(0),
  };

  for (const event of sorted) {
    if (event.transactionType === "dividend") {
      state = {
        ...state,
        acc: applyDividend(state.acc, state.qty, event),
      };
      continue;
    }

    if (event.transactionType === "stock_split") {
      if (state.qty <= POSITION_QTY_EPSILON) continue;
      const ratio = parseStockSplitNotes(event.notes);
      if (!ratio) continue;
      const scaled = applyStockSplitToPosition(
        {
          quantity: state.qty,
          avgCost: state.avgCost,
          avgCostBase: state.avgCost,
        },
        ratio,
      );
      state = {
        ...state,
        qty: scaled.quantity,
        avgCost: scaled.avgCost,
      };
      continue;
    }

    // Match Fleet: opening_balance replaces open lots (does not stack).
    if (event.transactionType === "opening_balance") {
      const absQty = event.quantity < 0 ? 0 : Math.abs(event.quantity);
      if (!Number.isFinite(absQty)) continue;
      let nextRound = state.acc.roundIndex;
      if (state.acc.sharesSold > POSITION_QTY_EPSILON) {
        closed.push(finalizeRound(state.acc, event.transactionDate));
        nextRound = state.acc.roundIndex + 1;
      } else if (state.qty > POSITION_QTY_EPSILON) {
        nextRound = state.acc.roundIndex + 1;
      }
      state = applyClosedOpeningBalanceAverage(event, absQty, nextRound);
      continue;
    }

    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;
    const absQty = Math.abs(delta);

    if (delta > 0) {
      const wasEmpty = state.qty <= POSITION_QTY_EPSILON;
      const fee = event.fee ?? 0;
      const buyCost = buyCostBaseEur(event, absQty);
      let qty = state.qty;
      let avgCost = state.avgCost;
      if (buyCost != null) {
        const priorCost = qty * (avgCost ?? 0);
        qty += absQty;
        avgCost = qty > 0 ? (priorCost + buyCost) / qty : null;
      } else {
        qty += absQty;
      }
      state = {
        qty,
        avgCost,
        acc: {
          ...state.acc,
          openDate: wasEmpty
            ? event.transactionDate
            : (state.acc.openDate ?? event.transactionDate),
          feesTotal: state.acc.feesTotal + fee,
          tradeTaxTotal: state.acc.tradeTaxTotal + (event.tax ?? 0),
        },
      };
      continue;
    }

    if (state.qty <= POSITION_QTY_EPSILON) continue;
    const sellQty = Math.min(absQty, state.qty);
    if (sellQty <= POSITION_QTY_EPSILON) continue;

    if (isBtcWatchNonRealizingExit(event.transactionType, event.externalRef)) {
      const qty = state.qty - sellQty;
      if (qty <= POSITION_QTY_EPSILON) {
        if (state.acc.sharesSold > POSITION_QTY_EPSILON) {
          closed.push(finalizeRound(state.acc, event.transactionDate));
        }
        state = {
          qty: 0,
          avgCost: null,
          acc: emptyAccumulators(state.acc.roundIndex + 1),
        };
      } else {
        state = { qty, avgCost: state.avgCost, acc: state.acc };
      }
      continue;
    }

    const { proceeds, sellFee, sellTax } = sellProceeds(event, absQty, sellQty);
    const costSold =
      state.avgCost != null && Number.isFinite(state.avgCost)
        ? state.avgCost * sellQty
        : 0;
    const qty = state.qty - sellQty;
    const acc: Accumulators = {
      ...state.acc,
      sharesSold: state.acc.sharesSold + sellQty,
      costBasisEur: state.acc.costBasisEur + costSold,
      grossProceedsEur: state.acc.grossProceedsEur + proceeds,
      feesTotal: state.acc.feesTotal + sellFee,
      sellFeesTotal: state.acc.sellFeesTotal + sellFee,
      tradeTaxTotal: state.acc.tradeTaxTotal + sellTax,
      sellTaxTotal: state.acc.sellTaxTotal + sellTax,
    };

    if (qty <= POSITION_QTY_EPSILON) {
      closed.push(finalizeRound(acc, event.transactionDate));
      state = {
        qty: 0,
        avgCost: null,
        acc: emptyAccumulators(acc.roundIndex + 1),
      };
    } else {
      state = { qty, avgCost: state.avgCost, acc };
    }
  }

  return closed;
}

function applyClosedOpeningBalanceAverage(
  event: ClosedRoundEvent,
  absQty: number,
  roundIndex: number,
): AverageState {
  if (absQty <= POSITION_QTY_EPSILON) {
    return { qty: 0, avgCost: null, acc: emptyAccumulators(roundIndex) };
  }
  const fee = event.fee ?? 0;
  const buyCost = buyCostBaseEur(event, absQty);
  return {
    qty: absQty,
    avgCost: buyCost != null && absQty > 0 ? buyCost / absQty : null,
    acc: {
      ...emptyAccumulators(roundIndex),
      openDate: event.transactionDate,
      feesTotal: fee,
      tradeTaxTotal: event.tax ?? 0,
    },
  };
}

function computeClosedRoundsFifo(
  events: ClosedRoundEvent[],
): ComputedClosedRound[] {
  const sorted = normalizeLedgerEventsForReplay(events).sort((a, b) =>
    ledgerEventSortKey(a).localeCompare(ledgerEventSortKey(b)),
  );

  const closed: ComputedClosedRound[] = [];
  let position: FifoPosition = {
    quantity: 0,
    avgCost: null,
    avgCostBase: null,
    lots: [],
  };
  let acc = emptyAccumulators(0);

  for (const event of sorted) {
    if (event.transactionType === "dividend") {
      acc = applyDividend(acc, position.quantity, event);
      continue;
    }

    if (event.transactionType === "stock_split") {
      if (position.quantity <= POSITION_QTY_EPSILON) continue;
      const ratio = parseStockSplitNotes(event.notes);
      if (!ratio) continue;
      position = applyFifoStockSplit(position, ratio);
      continue;
    }

    // Match Fleet: opening_balance replaces open lots (does not stack).
    if (event.transactionType === "opening_balance") {
      const absQty = event.quantity < 0 ? 0 : Math.abs(event.quantity);
      if (!Number.isFinite(absQty)) continue;
      let nextRound = acc.roundIndex;
      if (acc.sharesSold > POSITION_QTY_EPSILON) {
        closed.push(finalizeRound(acc, event.transactionDate));
        nextRound = acc.roundIndex + 1;
      } else if (position.quantity > POSITION_QTY_EPSILON) {
        nextRound = acc.roundIndex + 1;
      }
      if (absQty <= POSITION_QTY_EPSILON) {
        position = {
          quantity: 0,
          avgCost: null,
          avgCostBase: null,
          lots: [],
        };
        acc = emptyAccumulators(nextRound);
      } else {
        const fee = event.fee ?? 0;
        position = applyFifoIncrease(
          { quantity: 0, avgCost: null, avgCostBase: null, lots: [] },
          event,
          absQty,
        );
        acc = {
          ...emptyAccumulators(nextRound),
          openDate: event.transactionDate,
          feesTotal: fee,
          tradeTaxTotal: event.tax ?? 0,
        };
      }
      continue;
    }

    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;
    const absQty = Math.abs(delta);

    if (delta > 0) {
      const wasEmpty = position.quantity <= POSITION_QTY_EPSILON;
      const fee = event.fee ?? 0;
      position = applyFifoIncrease(position, event, absQty);
      acc = {
        ...acc,
        openDate: wasEmpty
          ? event.transactionDate
          : (acc.openDate ?? event.transactionDate),
        feesTotal: acc.feesTotal + fee,
        tradeTaxTotal: acc.tradeTaxTotal + (event.tax ?? 0),
      };
      continue;
    }

    if (position.quantity <= POSITION_QTY_EPSILON) continue;

    const decrease = applyFifoDecreaseWithBasis(position, absQty);
    position = decrease.position;
    if (decrease.quantitySold <= POSITION_QTY_EPSILON) continue;

    if (isBtcWatchNonRealizingExit(event.transactionType, event.externalRef)) {
      if (position.quantity <= POSITION_QTY_EPSILON) {
        if (acc.sharesSold > POSITION_QTY_EPSILON) {
          closed.push(finalizeRound(acc, event.transactionDate));
        }
        acc = emptyAccumulators(acc.roundIndex + 1);
      }
      continue;
    }

    const { proceeds, sellFee, sellTax } = sellProceeds(
      event,
      absQty,
      decrease.quantitySold,
    );
    // Unknown lot cost → do not invent 0 basis (would inflate closed P&L).
    // Still record proceeds/qty so the round can close; cost stays incomplete.
    const costSold = decrease.costBasisSoldBase;
    if (acc.openDate == null && decrease.openDate) {
      acc = { ...acc, openDate: decrease.openDate };
    }

    acc = {
      ...acc,
      sharesSold: acc.sharesSold + decrease.quantitySold,
      costBasisEur:
        costSold != null ? acc.costBasisEur + costSold : acc.costBasisEur,
      grossProceedsEur: acc.grossProceedsEur + proceeds,
      feesTotal: acc.feesTotal + sellFee,
      sellFeesTotal: acc.sellFeesTotal + sellFee,
      tradeTaxTotal: acc.tradeTaxTotal + sellTax,
      sellTaxTotal: acc.sellTaxTotal + sellTax,
    };

    if (position.quantity <= POSITION_QTY_EPSILON) {
      closed.push(finalizeRound(acc, event.transactionDate));
      acc = emptyAccumulators(acc.roundIndex + 1);
    }
  }

  return closed;
}

/**
 * Walk chronological events and emit one row per fully closed position round.
 * Each buy-after-zero starts a new round; prior closes remain in the result.
 *
 * Default **FIFO** (matches Fleet / bank Einstand). Pass `average` for classic
 * running-average cost on sells. Cost basis and proceeds are always portfolio
 * base (amountEur), never native trade price.
 */
export function computeClosedRoundsFromEvents(
  events: ClosedRoundEvent[],
  method: CostBasisMethod | string | null | undefined = "fifo",
): ComputedClosedRound[] {
  const normalized = normalizeCostBasisMethod(method);
  if (normalized === "average") {
    return computeClosedRoundsAverage(events);
  }
  return computeClosedRoundsFifo(events);
}
