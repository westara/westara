/**
 * Economic month P&L for tradable lots — unrealized on what is still open
 * plus realized on what was sold, both vs month-start mark or in-month buy.
 * Not lifetime P&L vs Einstand.
 */

import { money2 } from "@/lib/captain/bridge/bridge-month-wealth-shared";
import { isBtcWatchNonRealizingExit } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import { unitCostBaseForIncrease } from "@/lib/captain/ledger/avg-cost";
import { POSITION_QTY_EPSILON } from "@/lib/captain/ledger/constants";
import {
  normalizeLedgerEventsForReplay,
  parseStockSplitNotes,
} from "@/lib/captain/ledger/stock-split-shared";
import type { LedgerPositionEvent } from "@/lib/captain/ledger/types";
import { transactionQuantityDelta } from "@/lib/captain/reports/logbook-row-shared";

export type MonthStockPnlEvent = Pick<
  LedgerPositionEvent,
  | "transactionType"
  | "quantity"
  | "price"
  | "amountEur"
  | "fee"
  | "feeBase"
  | "tax"
  | "taxBase"
  | "transactionDate"
  | "createdAt"
  | "notes"
  | "externalRef"
>;

export type MonthStockPnlInput = {
  monthStart: string;
  /** Exclusive — first day of next month (`YYYY-MM-DD`). */
  nextMonthStart: string;
  events: readonly MonthStockPnlEvent[];
  /** Last close before month-start, portfolio base. */
  monthStartPrice: number | null;
  /** Current mark, portfolio base. Unused when the book is flat. */
  lastPrice: number | null;
};

export type MonthStockPnl = {
  realizedPnl: number;
  unrealizedPnl: number;
  totalPnl: number;
};

type EconomicLot = {
  quantity: number;
  /** EUR per share at entry to this month (month-start mark or buy). */
  entryMark: number | null;
};

function eventDay(event: MonthStockPnlEvent): string {
  return String(event.transactionDate).slice(0, 10);
}

function isInMonth(
  day: string,
  monthStart: string,
  nextMonthStart: string,
): boolean {
  return day >= monthStart && day < nextMonthStart;
}

function sellUnitBase(
  event: MonthStockPnlEvent,
  absQty: number,
): number | null {
  if (absQty <= POSITION_QTY_EPSILON) return null;
  const amount = Math.abs(event.amountEur);
  if (!Number.isFinite(amount)) return null;
  const fee =
    event.feeBase != null && Number.isFinite(event.feeBase) ? event.feeBase : 0;
  const tax =
    event.taxBase != null && Number.isFinite(event.taxBase) ? event.taxBase : 0;
  return (amount - fee - tax) / absQty;
}

function consumeFifo(
  lots: EconomicLot[],
  qty: number,
): { lots: EconomicLot[]; taken: EconomicLot[] } {
  let remaining = qty;
  const next: EconomicLot[] = [];
  const taken: EconomicLot[] = [];
  for (const lot of lots) {
    if (remaining <= POSITION_QTY_EPSILON) {
      next.push(lot);
      continue;
    }
    if (lot.quantity <= POSITION_QTY_EPSILON) continue;
    const take = Math.min(lot.quantity, remaining);
    taken.push({ quantity: take, entryMark: lot.entryMark });
    const left = lot.quantity - take;
    remaining -= take;
    if (left > POSITION_QTY_EPSILON) {
      next.push({ quantity: left, entryMark: lot.entryMark });
    }
  }
  return { lots: next, taken };
}

function applySplit(lots: EconomicLot[], factor: number): EconomicLot[] {
  if (!Number.isFinite(factor) || factor <= 0) return lots;
  return lots.map((lot) => ({
    quantity: lot.quantity * factor,
    entryMark:
      lot.entryMark != null && Number.isFinite(lot.entryMark)
        ? lot.entryMark / factor
        : null,
  }));
}

function slicePnl(
  qty: number,
  endMark: number | null,
  entryMark: number | null,
): number {
  if (
    qty <= POSITION_QTY_EPSILON ||
    endMark == null ||
    entryMark == null ||
    !Number.isFinite(endMark) ||
    !Number.isFinite(entryMark) ||
    endMark <= 0 ||
    entryMark <= 0
  ) {
    return 0;
  }
  return qty * (endMark - entryMark);
}

/**
 * Replay one account+symbol stream. `transfer_out` changes qty but does not
 * realize economic P&L (cash/Rest). BTC watch outs are the same.
 */
export function computeMonthStockEconomicPnl(
  input: MonthStockPnlInput,
): MonthStockPnl {
  const { monthStart, nextMonthStart, monthStartPrice, lastPrice } = input;
  const sorted = normalizeLedgerEventsForReplay([...input.events]);
  let lots: EconomicLot[] = [];
  let realizedPnl = 0;
  let stamped = false;

  const stampHeldThrough = () => {
    if (stamped) return;
    stamped = true;
    lots = lots.map((lot) => ({
      ...lot,
      entryMark:
        monthStartPrice != null &&
        Number.isFinite(monthStartPrice) &&
        monthStartPrice > 0
          ? monthStartPrice
          : null,
    }));
  };

  for (const event of sorted) {
    const day = eventDay(event);
    if (day >= nextMonthStart) break;
    if (day >= monthStart) stampHeldThrough();

    if (event.transactionType === "stock_split") {
      const ratio = parseStockSplitNotes(event.notes);
      if (ratio) {
        const factor = ratio.toQty / ratio.fromQty;
        lots = applySplit(lots, factor);
      }
      continue;
    }

    if (event.transactionType === "opening_balance") {
      const absQty = event.quantity < 0 ? 0 : Math.abs(event.quantity);
      if (!Number.isFinite(absQty) || absQty <= POSITION_QTY_EPSILON) {
        lots = [];
        continue;
      }
      const entryMark = isInMonth(day, monthStart, nextMonthStart)
        ? unitCostBaseForIncrease(event, absQty)
        : null;
      lots = [{ quantity: absQty, entryMark }];
      continue;
    }

    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;
    const absQty = Math.abs(delta);

    if (delta > 0) {
      const entryMark = isInMonth(day, monthStart, nextMonthStart)
        ? unitCostBaseForIncrease(event, absQty)
        : null;
      lots = [...lots, { quantity: absQty, entryMark }];
      continue;
    }

    const consumed = consumeFifo(lots, absQty);
    lots = consumed.lots;

    if (!isInMonth(day, monthStart, nextMonthStart)) continue;
    if (event.transactionType === "transfer_out") continue;
    if (isBtcWatchNonRealizingExit(event.transactionType, event.externalRef)) {
      continue;
    }

    const sellUnit = sellUnitBase(event, absQty);
    for (const piece of consumed.taken) {
      realizedPnl += slicePnl(piece.quantity, sellUnit, piece.entryMark);
    }
  }

  stampHeldThrough();

  let unrealizedPnl = 0;
  for (const lot of lots) {
    unrealizedPnl += slicePnl(lot.quantity, lastPrice, lot.entryMark);
  }

  const realized = money2(realizedPnl);
  const unrealized = money2(unrealizedPnl);
  return {
    realizedPnl: realized,
    unrealizedPnl: unrealized,
    totalPnl: money2(realized + unrealized),
  };
}

export function nextMonthStartIso(year: number, month: number): string {
  if (month === 12) return `${year + 1}-01-01`;
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}
