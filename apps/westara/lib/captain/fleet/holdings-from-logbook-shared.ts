/**
 * Pure open-position projection from chronological logbook events.
 *
 * Default method is **FIFO** (remaining-lot weighted avg for display).
 * `opening_balance` **replaces** open lots (does not stack) — matches Fleet
 * rebuild and realized/closed engines.
 *
 * @see docs/currency-model-contract.md#cost-basis
 */

import { cashAccountBalance } from "@/lib/captain/accounts/cash-balance-shared";
import {
  applyAvgCostDecrease,
  applyAvgCostIncrease,
  applyFifoDecrease,
  applyFifoIncrease,
  applyFifoOpeningBalance,
  applyFifoStockSplit,
  type CostBasisMethod,
  type FifoPosition,
  fifoLotUnitCost,
  fifoLotUnitCostBase,
  type LedgerPositionEvent,
  normalizeCostBasisMethod,
  POSITION_QTY_EPSILON,
  unitCostBaseForIncrease,
  unitCostForIncrease,
} from "@/lib/captain/ledger";
import {
  applyStockSplitToPosition,
  normalizeLedgerEventsForReplay,
  parseStockSplitNotes,
} from "@/lib/captain/ledger/stock-split-shared";
import { transactionQuantityDelta } from "@/lib/captain/reports/logbook-shared";

export type LogbookPositionEvent = LedgerPositionEvent;

export type ComputedPosition = {
  quantity: number;
  avgCost: number | null;
  avgCostBase: number | null;
};

export type { CostBasisMethod };
export { normalizeCostBasisMethod, POSITION_QTY_EPSILON };

function computeAveragePositionFromEvents(
  events: LogbookPositionEvent[],
): ComputedPosition {
  const sorted = normalizeLedgerEventsForReplay(events);

  let position = {
    quantity: 0,
    avgCost: null as number | null,
    avgCostBase: null as number | null,
  };

  for (const event of sorted) {
    if (event.transactionType === "stock_split") {
      const ratio = parseStockSplitNotes(event.notes);
      if (ratio) {
        position = applyStockSplitToPosition(position, ratio);
      }
      continue;
    }

    if (event.transactionType === "opening_balance") {
      const qty = event.quantity;
      if (!Number.isFinite(qty)) continue;
      // Cash overdraft is a signed opening; equities stay non-negative.
      if (qty < 0) {
        position = {
          quantity: qty,
          avgCost: unitCostForIncrease(event, Math.abs(qty)),
          avgCostBase: unitCostBaseForIncrease(event, Math.abs(qty)),
        };
        continue;
      }
      const absQty = qty;
      position = {
        quantity: absQty,
        avgCost: absQty > 0 ? unitCostForIncrease(event, absQty) : null,
        avgCostBase: absQty > 0 ? unitCostBaseForIncrease(event, absQty) : null,
      };
      continue;
    }

    const absQty = Math.abs(event.quantity);
    if (!Number.isFinite(absQty) || absQty === 0) continue;

    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;

    if (delta > 0) {
      position = applyAvgCostIncrease(position, event, absQty);
      continue;
    }

    position = applyAvgCostDecrease(position, absQty);
  }

  if (Math.abs(position.quantity) <= POSITION_QTY_EPSILON) {
    return { quantity: 0, avgCost: null, avgCostBase: null };
  }

  return position;
}

function computeFifoPositionFromEvents(
  events: LogbookPositionEvent[],
): ComputedPosition {
  const sorted = normalizeLedgerEventsForReplay(events);
  let position: FifoPosition = {
    quantity: 0,
    avgCost: null,
    avgCostBase: null,
    lots: [],
  };

  for (const event of sorted) {
    if (event.transactionType === "stock_split") {
      const ratio = parseStockSplitNotes(event.notes);
      if (ratio) {
        position = applyFifoStockSplit(position, ratio);
      }
      continue;
    }

    if (event.transactionType === "opening_balance") {
      const qty = event.quantity;
      if (!Number.isFinite(qty)) continue;
      if (qty < 0) {
        position = {
          quantity: qty,
          avgCost: unitCostForIncrease(event, Math.abs(qty)),
          avgCostBase: unitCostBaseForIncrease(event, Math.abs(qty)),
          lots: [],
        };
        continue;
      }
      position = applyFifoOpeningBalance(event, qty);
      continue;
    }

    const absQty = Math.abs(event.quantity);
    if (!Number.isFinite(absQty) || absQty === 0) continue;

    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;

    if (delta > 0) {
      position = applyFifoIncrease(position, event, absQty);
      continue;
    }

    position = applyFifoDecrease(position, absQty);
  }

  if (Math.abs(position.quantity) <= POSITION_QTY_EPSILON) {
    return { quantity: 0, avgCost: null, avgCostBase: null };
  }

  return {
    quantity: position.quantity,
    avgCost: position.avgCost,
    avgCostBase: position.avgCostBase,
  };
}

/**
 * Open position from chronological logbook events.
 * @param method Profile cost basis — default `fifo` (schema default).
 */
export function computePositionFromEvents(
  events: LogbookPositionEvent[],
  method: CostBasisMethod | string | null | undefined = "fifo",
): ComputedPosition {
  const normalized = normalizeCostBasisMethod(method);
  if (normalized === "average") {
    return computeAveragePositionFromEvents(events);
  }
  return computeFifoPositionFromEvents(events);
}

/**
 * Cash holding (EUR/USD/… symbol): signed cash-flow balance, never clamped.
 * Long-only lot logic would floor 50 − 120 at 0 and drop the cash; cash may
 * go negative. Fee rows count (|quantity|, or |amountEur| when qty is 0).
 */
export function computeCashPositionFromEvents(
  events: LogbookPositionEvent[],
): ComputedPosition {
  let unitCost: number | null = null;
  const balance = cashAccountBalance(
    events.map((event) => {
      const qty = Number.isFinite(event.quantity) ? event.quantity : 0;
      if (qty !== 0 && Number.isFinite(event.amountEur) && event.amountEur) {
        unitCost = Math.abs(event.amountEur) / Math.abs(qty);
      }
      return {
        transactionType: event.transactionType,
        value: qty !== 0 ? qty : event.amountEur,
        transactionDate: event.transactionDate,
        createdAt: event.createdAt,
      };
    }),
  );
  if (Math.abs(balance) <= POSITION_QTY_EPSILON) {
    return { quantity: 0, avgCost: null, avgCostBase: null };
  }
  const cost = unitCost ?? 1;
  return { quantity: balance, avgCost: cost, avgCostBase: cost };
}

export type AvgCostWalkStep = ComputedPosition & {
  eventId?: string;
  transactionDate: string;
  transactionType: string;
};

/**
 * Avg cost after each chronological event — same engine as the open position.
 * Used to step Einstand on the position price chart.
 */
export function walkAvgCostAfterEvents(
  events: LogbookPositionEvent[],
  method: CostBasisMethod | string | null | undefined = "fifo",
): AvgCostWalkStep[] {
  const sorted = normalizeLedgerEventsForReplay(events);
  return sorted.map((event, index) => {
    const position = computePositionFromEvents(
      sorted.slice(0, index + 1),
      method,
    );
    return {
      ...position,
      eventId: event.id,
      transactionDate: event.transactionDate,
      transactionType: event.transactionType,
    };
  });
}

/**
 * Remaining purchase lots under FIFO, with buy price and fees kept separate.
 * Used by `list_holding_lots`. Stock splits keep the absolute fee and scale
 * the per-unit price. Partial sells reduce fee in proportion to quantity.
 */
export type OpenPurchaseLot = {
  quantity: number;
  /** Trade price per unit before fees, when known. */
  buyPrice: number | null;
  /** Absolute remaining fee in trade / native currency. */
  fees: number;
  /** Absolute remaining fee in portfolio base, when known. */
  feesBase: number | null;
  /** Per-share cost including fees (native). */
  unitCost: number | null;
  /** Per-share cost including fees (portfolio base). */
  unitCostBase: number | null;
  /** Buy / opening_balance date (YYYY-MM-DD). */
  buyDate: string | null;
  /** Trade currency of this lot's price and fee. */
  currency?: string | null;
};

type TrackedLot = {
  quantity: number;
  buyPrice: number | null;
  fees: number;
  feesBase: number | null;
  unitCost: number | null;
  unitCostBase: number | null;
  buyDate: string | null;
  currency: string | null;
};

function trackedOpenDate(
  event: Pick<LedgerPositionEvent, "transactionDate">,
): string | null {
  return typeof event.transactionDate === "string" &&
    event.transactionDate.trim()
    ? event.transactionDate
    : null;
}

function pushTrackedLot(
  lots: TrackedLot[],
  event: Pick<
    LedgerPositionEvent,
    "price" | "amountEur" | "fee" | "feeBase" | "transactionDate" | "currency"
  >,
  absQty: number,
): void {
  if (absQty <= POSITION_QTY_EPSILON) return;
  const fee = event.fee ?? 0;
  const feesBase =
    event.feeBase == null
      ? null
      : Number.isFinite(event.feeBase)
        ? event.feeBase
        : null;
  lots.push({
    quantity: absQty,
    buyPrice:
      event.price != null && Number.isFinite(event.price) ? event.price : null,
    fees: Number.isFinite(fee) ? fee : 0,
    feesBase,
    unitCost: fifoLotUnitCost(event, absQty),
    unitCostBase: fifoLotUnitCostBase(event, absQty),
    buyDate: trackedOpenDate(event),
    currency: event.currency?.trim()
      ? event.currency.trim().toUpperCase()
      : null,
  });
}

function consumeTrackedLots(lots: TrackedLot[], absQty: number): TrackedLot[] {
  if (absQty <= POSITION_QTY_EPSILON) return lots;
  let remaining = absQty;
  const next: TrackedLot[] = lots.map((lot) => ({ ...lot }));
  for (const lot of next) {
    if (remaining <= POSITION_QTY_EPSILON) break;
    if (lot.quantity <= POSITION_QTY_EPSILON) continue;
    const take = Math.min(lot.quantity, remaining);
    const left = lot.quantity - take;
    const ratio = lot.quantity > 0 ? left / lot.quantity : 0;
    lot.quantity = left;
    lot.fees = lot.fees * ratio;
    if (lot.feesBase != null) lot.feesBase = lot.feesBase * ratio;
    remaining -= take;
  }
  return next.filter((lot) => lot.quantity > POSITION_QTY_EPSILON);
}

function splitTrackedLots(lots: TrackedLot[], factor: number): TrackedLot[] {
  if (!Number.isFinite(factor) || factor <= 0) return lots;
  return lots.map((lot) => ({
    quantity: lot.quantity * factor,
    buyPrice:
      lot.buyPrice != null && Number.isFinite(lot.buyPrice)
        ? lot.buyPrice / factor
        : null,
    fees: lot.fees,
    feesBase: lot.feesBase,
    unitCost:
      lot.unitCost != null && Number.isFinite(lot.unitCost)
        ? lot.unitCost / factor
        : null,
    unitCostBase:
      lot.unitCostBase != null && Number.isFinite(lot.unitCostBase)
        ? lot.unitCostBase / factor
        : null,
    buyDate: lot.buyDate,
    currency: lot.currency,
  }));
}

export function computeOpenPurchaseLotsFromEvents(
  events: LogbookPositionEvent[],
): OpenPurchaseLot[] {
  const sorted = normalizeLedgerEventsForReplay(events);
  let lots: TrackedLot[] = [];

  for (const event of sorted) {
    if (event.transactionType === "stock_split") {
      const ratio = parseStockSplitNotes(event.notes);
      if (ratio) {
        lots = splitTrackedLots(lots, ratio.toQty / ratio.fromQty);
      }
      continue;
    }

    if (event.transactionType === "opening_balance") {
      const qty = event.quantity;
      if (!Number.isFinite(qty)) continue;
      // Replace open lots (same as FIFO opening_balance).
      lots = [];
      if (qty > POSITION_QTY_EPSILON) {
        pushTrackedLot(lots, event, qty);
      }
      continue;
    }

    const absQty = Math.abs(event.quantity);
    if (!Number.isFinite(absQty) || absQty === 0) continue;

    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;

    if (delta > 0) {
      pushTrackedLot(lots, event, absQty);
      continue;
    }

    lots = consumeTrackedLots(lots, absQty);
  }

  return lots
    .filter((lot) => lot.quantity > POSITION_QTY_EPSILON)
    .map((lot) => ({
      quantity: lot.quantity,
      buyPrice: lot.buyPrice,
      fees: Math.round((lot.fees + Number.EPSILON) * 1e8) / 1e8,
      feesBase:
        lot.feesBase == null
          ? null
          : Math.round((lot.feesBase + Number.EPSILON) * 1e8) / 1e8,
      unitCost: lot.unitCost,
      unitCostBase: lot.unitCostBase,
      buyDate: lot.buyDate,
      currency: lot.currency,
    }));
}

export function openingBalanceImportHash(
  accountId: string,
  symbol: string,
): string {
  return `ob:${accountId}:${symbol.toUpperCase()}`;
}
