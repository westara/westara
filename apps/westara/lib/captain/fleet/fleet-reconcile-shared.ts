import {
  computeCashPositionFromEvents,
  computePositionFromEvents,
  type LogbookPositionEvent,
} from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import { LOGBOOK_RECONCILE_QTY_EPSILON } from "@/lib/captain/reports/logbook-shared";

export type FleetReconcile = {
  logbookNetQuantity: number;
  eventCount: number;
  mismatch: boolean;
};

export function fleetPositionKey(accountId: string, symbol: string): string {
  return `${accountId}:${symbol.trim().toUpperCase()}`;
}

/** Instrument overlay key — two members can list the same ticker. */
export function fleetInstrumentLookupKey(
  userId: string,
  symbol: string,
): string {
  return `${userId}:${symbol.trim().toUpperCase()}`;
}

export const FLEET_ROW_DATA_ATTR = "data-fleet-row";

function escapeAttrValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function fleetRowSelector(accountId: string, symbol: string): string {
  const key = fleetPositionKey(accountId, symbol);
  return `[${FLEET_ROW_DATA_ATTR}="${escapeAttrValue(key)}"]`;
}

export function scrollFleetRowIntoView(accountId: string, symbol: string) {
  if (typeof document === "undefined") return;

  requestAnimationFrame(() => {
    const nodes = document.querySelectorAll<HTMLElement>(
      fleetRowSelector(accountId, symbol),
    );
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        node.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }
  });
}

export function buildFleetReconcile(input: {
  fleetQuantity: number;
  logbookNetQuantity: number;
  eventCount: number;
}): FleetReconcile {
  const { fleetQuantity, logbookNetQuantity, eventCount } = input;
  let mismatch = false;

  if (eventCount === 0 && fleetQuantity > LOGBOOK_RECONCILE_QTY_EPSILON) {
    mismatch = true;
  } else if (
    eventCount > 0 &&
    Math.abs(fleetQuantity - logbookNetQuantity) > LOGBOOK_RECONCILE_QTY_EPSILON
  ) {
    mismatch = true;
  }

  return {
    logbookNetQuantity,
    eventCount,
    mismatch,
  };
}

export type LogbookNetQuantityRow = {
  accountId: string;
  symbol: string;
  transactionType: string;
  quantity: string | number;
  transactionDate?: string | Date | null;
  createdAt?: string | Date | null;
  notes?: string | null;
  price?: string | number | null;
  amountEur?: string | number | null;
  fee?: string | number | null;
};

function reconcileNum(
  value: string | number | null | undefined,
): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapLogbookNetEvent(
  row: Omit<LogbookNetQuantityRow, "accountId" | "symbol">,
): LogbookPositionEvent {
  // Qty reconcile only — feeBase omitted (cost not needed for net quantity).
  return {
    transactionType: row.transactionType,
    quantity: reconcileNum(row.quantity) ?? 0,
    price: reconcileNum(row.price),
    amountEur: reconcileNum(row.amountEur) ?? 0,
    fee: reconcileNum(row.fee) ?? 0,
    transactionDate: normalizeLedgerEventDate(row.transactionDate),
    createdAt: row.createdAt ?? undefined,
    notes: row.notes,
  };
}

/** Replay-aware net quantity (matches fleet rebuild, including stock splits). */
export function computeLogbookNetQuantityFromRows(
  rows: Array<Omit<LogbookNetQuantityRow, "accountId" | "symbol">>,
  symbol?: string,
): { netQuantity: number; eventCount: number } {
  if (rows.length === 0) return { netQuantity: 0, eventCount: 0 };
  const events = rows.map(mapLogbookNetEvent);
  const position =
    symbol && isLogbookCashSymbol(symbol)
      ? computeCashPositionFromEvents(events)
      : computePositionFromEvents(events);
  return { netQuantity: position.quantity, eventCount: rows.length };
}

export function foldLogbookNetQuantities(
  rows: LogbookNetQuantityRow[],
): Map<string, { netQuantity: number; eventCount: number }> {
  const buckets = new Map<string, LogbookNetQuantityRow[]>();

  for (const row of rows) {
    const key = fleetPositionKey(row.accountId, row.symbol);
    const bucket = buckets.get(key) ?? [];
    bucket.push(row);
    buckets.set(key, bucket);
  }

  const map = new Map<string, { netQuantity: number; eventCount: number }>();
  for (const [key, bucket] of buckets) {
    map.set(key, computeLogbookNetQuantityFromRows(bucket, bucket[0]?.symbol));
  }

  return map;
}

/** Sum replay-aware net quantities per ticker (across all accounts). */
export function foldLogbookReplayNetQuantitiesBySymbol(
  rows: LogbookNetQuantityRow[],
): Map<string, number> {
  const byPosition = foldLogbookNetQuantities(rows);
  const bySymbol = new Map<string, number>();

  for (const [key, position] of byPosition) {
    const separator = key.indexOf(":");
    const symbol = separator >= 0 ? key.slice(separator + 1) : key;
    bySymbol.set(symbol, (bySymbol.get(symbol) ?? 0) + position.netQuantity);
  }

  return bySymbol;
}

export type FleetReconcileBadgeKey = "noEvents" | "drift";

export function fleetReconcileBadgeKey(
  reconcile: FleetReconcile,
): FleetReconcileBadgeKey | null {
  if (!reconcile.mismatch) return null;
  if (reconcile.eventCount === 0) return "noEvents";
  return "drift";
}
