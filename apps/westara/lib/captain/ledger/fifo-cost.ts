/**
 * FIFO (first-in, first-out) lot cost for open positions and realized sells.
 * Remaining-lot weighted average is exposed as avgCost / avgCostBase so Fleet
 * can keep using quantity × avg for Einstand / cost basis totals.
 */

import {
  unitCostBaseForIncrease,
  unitCostForIncrease,
} from "@/lib/captain/ledger/avg-cost";
import { POSITION_QTY_EPSILON } from "@/lib/captain/ledger/constants";
import type { StockSplitRatio } from "@/lib/captain/ledger/stock-split-shared";
import type { LedgerPositionEvent } from "@/lib/captain/ledger/types";

export type FifoLot = {
  quantity: number;
  /** Per-share cost in trade / native units (fees folded in when known). */
  unitCost: number | null;
  /** Per-share cost in portfolio base (amountEur + feeBase) / qty. */
  unitCostBase: number | null;
  /** Lot open date (buy / opening_balance) for holding-days on sells. */
  openDate: string | null;
};

export type FifoPosition = {
  quantity: number;
  avgCost: number | null;
  avgCostBase: number | null;
  lots: FifoLot[];
};

export type FifoDecreaseResult = {
  position: FifoPosition;
  /** Quantity actually taken from open lots (clipped to available). */
  quantitySold: number;
  /**
   * Portfolio-base cost of shares sold.
   * Null when any consumed lot lacked unitCostBase (cannot invent P&L).
   */
  costBasisSoldBase: number | null;
  /** Earliest open date among lots sold (FIFO first lot). */
  openDate: string | null;
  /** True when requested qty exceeded open quantity. */
  clipped: boolean;
};

function emptyFifoPosition(): FifoPosition {
  return { quantity: 0, avgCost: null, avgCostBase: null, lots: [] };
}

/** Native unit cost for a new lot — fold absolute fee into per-share when price known. */
export function fifoLotUnitCost(
  event: Pick<LedgerPositionEvent, "price" | "amountEur" | "fee">,
  absQty: number,
): number | null {
  if (absQty <= 0) return null;
  const fee = event.fee ?? 0;
  if (event.price != null && Number.isFinite(event.price) && event.price > 0) {
    return (event.price * absQty + fee) / absQty;
  }
  const base = unitCostForIncrease(event, absQty);
  if (base == null) return null;
  // unitCostForIncrease ignored fee when falling back to amountEur/qty
  if (fee > 0 && (event.price == null || event.price <= 0)) {
    return base + fee / absQty;
  }
  return base;
}

export function fifoLotUnitCostBase(
  event: Pick<LedgerPositionEvent, "price" | "amountEur" | "feeBase" | "fee">,
  absQty: number,
): number | null {
  // Pass price so settlementAwareBaseTotal can tell Kurswert vs Abrechnungsbetrag.
  return unitCostBaseForIncrease(event, absQty);
}

function summarizeLots(lots: FifoLot[]): FifoPosition {
  let quantity = 0;
  let cost = 0;
  let costBase = 0;
  /** True only when every remaining lot has a usable unit cost (no dilution). */
  let allNative = true;
  let allBase = true;

  for (const lot of lots) {
    if (lot.quantity <= POSITION_QTY_EPSILON) continue;
    quantity += lot.quantity;
    if (lot.unitCost != null && Number.isFinite(lot.unitCost)) {
      cost += lot.quantity * lot.unitCost;
    } else {
      allNative = false;
    }
    if (lot.unitCostBase != null && Number.isFinite(lot.unitCostBase)) {
      costBase += lot.quantity * lot.unitCostBase;
    } else {
      allBase = false;
    }
  }

  if (quantity <= POSITION_QTY_EPSILON) {
    return emptyFifoPosition();
  }

  return {
    quantity,
    // Incomplete lots must not dilute a partial sum into a fake average.
    avgCost: allNative ? cost / quantity : null,
    avgCostBase: allBase ? costBase / quantity : null,
    lots: lots.filter((lot) => lot.quantity > POSITION_QTY_EPSILON),
  };
}

export function applyFifoIncrease(
  position: FifoPosition,
  event: Pick<
    LedgerPositionEvent,
    "price" | "amountEur" | "fee" | "feeBase" | "transactionDate"
  >,
  absQty: number,
): FifoPosition {
  if (absQty <= POSITION_QTY_EPSILON) return position;
  const openDate =
    typeof event.transactionDate === "string" && event.transactionDate.trim()
      ? event.transactionDate
      : null;
  const lot: FifoLot = {
    quantity: absQty,
    unitCost: fifoLotUnitCost(event, absQty),
    unitCostBase: fifoLotUnitCostBase(event, absQty),
    openDate,
  };
  return summarizeLots([...position.lots, lot]);
}

/**
 * Consume oldest lots first (FIFO).
 * Oversells clip to open quantity (same as average-cost path / bank books).
 */
export function applyFifoDecrease(
  position: FifoPosition,
  absQty: number,
): FifoPosition {
  return applyFifoDecreaseWithBasis(position, absQty).position;
}

/**
 * FIFO sell: consume oldest lots and report portfolio-base cost of shares sold.
 * Clips to available quantity (does not invent oversold lots).
 */
export function applyFifoDecreaseWithBasis(
  position: FifoPosition,
  absQty: number,
): FifoDecreaseResult {
  if (
    absQty <= POSITION_QTY_EPSILON ||
    position.quantity <= POSITION_QTY_EPSILON
  ) {
    return {
      position,
      quantitySold: 0,
      costBasisSoldBase: null,
      openDate: null,
      clipped: absQty > POSITION_QTY_EPSILON,
    };
  }

  const available = position.quantity;
  const sellQty = Math.min(absQty, available);
  const clipped = absQty > available + POSITION_QTY_EPSILON;
  let remaining = sellQty;
  const lots = position.lots.map((lot) => ({ ...lot }));

  let costBase = 0;
  let hasAllBase = true;
  let openDate: string | null = null;

  for (const lot of lots) {
    if (remaining <= POSITION_QTY_EPSILON) break;
    if (lot.quantity <= POSITION_QTY_EPSILON) continue;
    const take = Math.min(lot.quantity, remaining);
    if (openDate == null && lot.openDate) openDate = lot.openDate;
    if (lot.unitCostBase != null && Number.isFinite(lot.unitCostBase)) {
      costBase += take * lot.unitCostBase;
    } else {
      hasAllBase = false;
    }
    lot.quantity -= take;
    remaining -= take;
  }

  return {
    position: summarizeLots(lots),
    quantitySold: sellQty,
    costBasisSoldBase: hasAllBase ? costBase : null,
    openDate,
    clipped,
  };
}

export function applyFifoOpeningBalance(
  event: Pick<
    LedgerPositionEvent,
    "price" | "amountEur" | "fee" | "feeBase" | "transactionDate"
  >,
  absQty: number,
): FifoPosition {
  if (absQty <= POSITION_QTY_EPSILON) return emptyFifoPosition();
  return applyFifoIncrease(emptyFifoPosition(), event, absQty);
}

export function applyFifoStockSplit(
  position: FifoPosition,
  ratio: StockSplitRatio,
): FifoPosition {
  if (position.quantity <= POSITION_QTY_EPSILON) return position;
  const factor = ratio.toQty / ratio.fromQty;
  if (!Number.isFinite(factor) || factor <= 0) return position;

  const lots = position.lots.map((lot) => ({
    quantity: lot.quantity * factor,
    unitCost:
      lot.unitCost != null && Number.isFinite(lot.unitCost)
        ? lot.unitCost / factor
        : null,
    unitCostBase:
      lot.unitCostBase != null && Number.isFinite(lot.unitCostBase)
        ? lot.unitCostBase / factor
        : null,
    openDate: lot.openDate,
  }));

  return summarizeLots(lots);
}
