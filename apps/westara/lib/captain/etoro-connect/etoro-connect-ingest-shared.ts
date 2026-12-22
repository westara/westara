/**
 * Map eToro public-API closed trades / open fills / cash / dividends onto
 * the same BrokerTransactionRow + etoro: identity as the CSV parser.
 */

import { etoroIsoDateOnly } from "@/lib/captain/etoro-connect/etoro-connect-vendor-shared";
import {
  classifyEtoroLot,
  isEtoroCopyLot,
  resolveEtoroTradeSymbol,
} from "@/lib/captain/etoro-connect/etoro-lot-policy-shared";
import { suggestCaptainTicker } from "@/lib/captain/import/import-symbol-resolve-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import {
  type EtoroSkipCounts,
  type EtoroSkipReason,
  etoroImportIdentity,
} from "@/lib/captain/import/parsers/etoro-identity-shared";
import { parseOptionalIsin } from "@/lib/captain/pricing/instrument-shared";

export type { EtoroLotFields } from "@/lib/captain/etoro-connect/etoro-lot-policy-shared";
export {
  classifyEtoroLot,
  isEtoroCopyLot,
  resolveEtoroTradeSymbol,
} from "@/lib/captain/etoro-connect/etoro-lot-policy-shared";

export function etoroCopyLotNeedsBook(
  lot: Parameters<typeof classifyEtoroLot>[0],
): boolean {
  return (
    isEtoroCopyLot(lot) && classifyEtoroLot(lot, { copyBook: true }) === null
  );
}

export type EtoroApiClosedTrade = {
  positionId: number | string;
  instrumentId?: number | null;
  isBuy?: boolean | null;
  leverage?: number | null;
  openRate?: number | null;
  closeRate?: number | null;
  openTimestamp?: string | null;
  closeTimestamp?: string | null;
  units?: number | null;
  fees?: number | null;
  socialTradeId?: number | null;
  parentPositionId?: number | null;
  /** Opening order. Partial-close slices share this with the booked position. */
  orderId?: number | string | null;
  symbol?: string | null;
  name?: string | null;
  isin?: string | null;
  assetType?: string | null;
  direction?: string | null;
  /** Closed history often omits this. Callers may still pass it for lot policy. */
  settlementType?: string | null;
  currency?: string | null;
};

export type EtoroApiCashMove = {
  id?: string | number | null;
  bookedOn: string;
  amount: number;
  kind: "deposit" | "withdrawal";
  details?: string | null;
  currency?: string | null;
};

export type EtoroApiDividend = {
  positionId?: string | number | null;
  bookedOn: string;
  amount: number;
  symbol?: string | null;
  name?: string | null;
  isin?: string | null;
  currency?: string | null;
};

const CASH_SYMBOL = "CASH";

function bump(skipped: EtoroSkipCounts, reason: EtoroSkipReason): void {
  skipped[reason] += 1;
}

function isoDate(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const iso = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
}

export type EtoroApiOpenPosition = {
  positionId: number | string;
  symbol?: string | null;
  name?: string | null;
  isin?: string | null;
  units?: number | null;
  openRate?: number | null;
  openTimestamp?: string | null;
  leverage?: number | null;
  settlementType?: string | null;
  direction?: string | null;
  assetType?: string | null;
  currency?: string | null;
  socialTradeId?: number | null;
};

function positionLegRow(input: {
  date: string;
  account: string;
  resolved: { symbol: string; name: string; isin?: string };
  type: "Buy" | "Sell";
  units: number;
  price: number | undefined;
  fee: number;
  currency: string;
  positionId: string;
  leg: "open" | "close";
}): BrokerTransactionRow {
  return {
    Date: input.date,
    Account: input.account,
    Symbol: input.resolved.symbol,
    Name: input.resolved.name,
    Type: input.type,
    Qty: input.units,
    Price: input.price,
    Amount: input.price != null ? input.units * input.price : undefined,
    Fee: input.fee,
    Tax: 0,
    Currency: input.currency,
    ISIN: input.resolved.isin,
    "External Ref": etoroImportIdentity({
      kind: "pos",
      id: input.positionId,
      leg: input.leg,
    }),
  };
}

function parseEtoroOpenRate(raw: unknown): number | undefined {
  const n = Math.abs(Number(raw ?? 0));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** True when a vendor open fill can land as a CSV open-leg Buy (E7). */
export function etoroOpenFillIsPersistable(
  position: EtoroApiOpenPosition,
): boolean {
  if (classifyEtoroLot(position)) return false;
  if (!resolveEtoroTradeSymbol(position)) return false;
  if (!isoDate(position.openTimestamp)) return false;
  if (!(Math.abs(Number(position.units ?? 0)) > 0)) return false;
  if (!String(position.positionId ?? "").trim()) return false;
  return parseEtoroOpenRate(position.openRate) != null;
}

export type EtoroMapAccountOptions = {
  /** Child CopyTrader depot name. When set, copy lots persist there. */
  copyAccountName?: string | null;
};

/** Booked open a partial-close slice should follow (close only, same ticker). */
export type EtoroBookedOpen = {
  symbol: string;
  account: string;
  /** Units on the open leg. Used to tell a full-size open from one taken after a split. */
  units: number;
};

/** Non-zero opening order id. eToro sends `0` when the field is empty. */
export function etoroOrderId(raw: unknown): string | null {
  if (raw == null) return null;
  const id = String(raw).trim();
  if (!id || id === "0") return null;
  return id;
}

/**
 * orderId → booking for positions we already have an open for.
 * A later history row with the same orderId is a partial-close slice
 * (new position id, same open). It must not open a second lot.
 */
export function etoroOrderBookingsFromCloses(
  trades: ReadonlyArray<
    Pick<EtoroApiClosedTrade, "positionId" | "orderId" | "units">
  >,
  bookedByPositionId: ReadonlyMap<string, EtoroBookedOpen>,
): Map<string, EtoroBookedOpen> {
  const grouped = new Map<
    string,
    { units: number; booked?: EtoroBookedOpen; sawBookedClose: boolean }
  >();
  for (const trade of trades) {
    const positionId = String(trade.positionId ?? "").trim();
    const orderId = etoroOrderId(trade.orderId);
    if (!positionId || !orderId) continue;
    const units = Math.abs(Number(trade.units ?? 0));
    const slot = grouped.get(orderId) ?? {
      units: 0,
      sawBookedClose: false,
    };
    if (Number.isFinite(units)) slot.units += units;
    const booked = bookedByPositionId.get(positionId);
    if (booked?.symbol) {
      slot.booked = booked;
      slot.sawBookedClose = true;
    }
    grouped.set(orderId, slot);
  }
  const out = new Map<string, EtoroBookedOpen>();
  for (const [orderId, slot] of grouped) {
    if (!slot.sawBookedClose || !slot.booked) continue;
    // The open still contains every slice in this batch. An open recorded
    // after the split is only the remainder and must not take the slice again.
    if (!(slot.booked.units + 1e-8 >= slot.units)) continue;
    out.set(orderId, slot.booked);
  }
  return out;
}

function refusedEtoroSettlement(trade: {
  direction?: string | null;
  settlementType?: string | null;
}): boolean {
  const direction = (trade.direction ?? "long").toLowerCase();
  if (direction === "short") return true;
  const settlement = (trade.settlementType ?? "").toLowerCase();
  return (
    settlement === "trs" || settlement === "cmt" || settlement === "realfutures"
  );
}

function accountForLot(
  lot: { socialTradeId?: number | null; direction?: string | null },
  defaultAccount: string,
  skipped: EtoroSkipCounts,
  options?: EtoroMapAccountOptions,
): string | null {
  if (!isEtoroCopyLot(lot)) {
    const reason = classifyEtoroLot(lot);
    if (reason) {
      bump(skipped, reason);
      return null;
    }
    return defaultAccount;
  }
  const reason = classifyEtoroLot(lot, { copyBook: true });
  if (reason) {
    bump(skipped, reason);
    return null;
  }
  const copyName = options?.copyAccountName?.trim();
  if (!copyName) {
    bump(skipped, "copy");
    return null;
  }
  return copyName;
}

export function mapEtoroApiOpenPosition(
  position: EtoroApiOpenPosition,
  defaultAccount: string,
  skipped: EtoroSkipCounts,
  options?: EtoroMapAccountOptions,
): BrokerTransactionRow | null {
  const account = accountForLot(position, defaultAccount, skipped, options);
  if (!account) return null;
  const resolved = resolveEtoroTradeSymbol(position);
  const openDate = isoDate(position.openTimestamp);
  const units = Math.abs(Number(position.units ?? 0));
  const positionId = String(position.positionId ?? "").trim();
  const openRate = parseEtoroOpenRate(position.openRate);
  if (!resolved || !openDate || units <= 0 || !positionId || openRate == null) {
    bump(skipped, "unmapped");
    return null;
  }
  const currency =
    (position.currency ?? "USD").toUpperCase().slice(0, 3) || "USD";
  return positionLegRow({
    date: openDate,
    account,
    resolved,
    type: "Buy",
    units,
    price: openRate,
    fee: 0,
    currency,
    positionId,
    leg: "open",
  });
}

export function mapEtoroApiClosedTrade(
  trade: EtoroApiClosedTrade,
  defaultAccount: string,
  skipped: EtoroSkipCounts,
  existingOpenIds?: ReadonlySet<string>,
  openSymbolById?: ReadonlyMap<string, string>,
  options?: EtoroMapAccountOptions,
  orderBookings?: ReadonlyMap<string, EtoroBookedOpen>,
): BrokerTransactionRow[] {
  const positionId = String(trade.positionId ?? "").trim();
  const copy = isEtoroCopyLot(trade);
  const reason = copy
    ? classifyEtoroLot(trade, { copyBook: true })
    : classifyEtoroLot(trade);
  const ownOpen =
    positionId.length > 0 && Boolean(existingOpenIds?.has(positionId));
  const orderId = etoroOrderId(trade.orderId);
  const linked = !ownOpen && orderId ? orderBookings?.get(orderId) : undefined;
  // History omits settlement. A partial close is a new position id that
  // shares the opening order with a lot we already booked at full size.
  const followSibling =
    Boolean(linked?.symbol) &&
    reason !== "leverage" &&
    reason !== "copy" &&
    !refusedEtoroSettlement(trade);
  const followOpen = Boolean(reason) && ownOpen;
  if (reason && !followOpen && !followSibling) {
    bump(skipped, reason);
    return [];
  }
  const linkedAccount = followSibling ? linked?.account.trim() : "";
  const account =
    linkedAccount ||
    (copy && !followOpen
      ? accountForLot(trade, defaultAccount, skipped, options)
      : copy
        ? options?.copyAccountName?.trim() || defaultAccount
        : defaultAccount);
  if (!account) return [];
  const bookedSymbol =
    openSymbolById?.get(positionId)?.trim() ||
    (followSibling ? linked?.symbol.trim() : undefined);
  const resolved = bookedSymbol
    ? {
        symbol: bookedSymbol,
        name: (trade.name || bookedSymbol).trim(),
        isin: parseOptionalIsin(trade.isin ?? "") ?? undefined,
      }
    : resolveEtoroTradeSymbol(trade);
  const openDate = isoDate(trade.openTimestamp);
  const closeDate = isoDate(trade.closeTimestamp);
  const units = Math.abs(Number(trade.units ?? 0));
  if (!resolved || !openDate || !closeDate || units <= 0 || !positionId) {
    if (!followOpen) bump(skipped, "unmapped");
    return [];
  }
  const currency = (trade.currency ?? "USD").toUpperCase().slice(0, 3) || "USD";
  const openRate = Math.abs(Number(trade.openRate ?? 0)) || undefined;
  const closeRate = Math.abs(Number(trade.closeRate ?? 0)) || undefined;
  const fee = Math.abs(Number(trade.fees ?? 0)) || 0;
  const close = positionLegRow({
    date: closeDate,
    account,
    resolved,
    type: "Sell",
    units,
    price: closeRate,
    fee,
    currency,
    positionId,
    leg: "close",
  });
  if (followOpen || followSibling) return [close];
  return [
    positionLegRow({
      date: openDate,
      account,
      resolved,
      type: "Buy",
      units,
      price: openRate,
      fee: 0,
      currency,
      positionId,
      leg: "open",
    }),
    close,
  ];
}

export function etoroPositionIdFromOpenRef(
  ref: string | null | undefined,
): string | null {
  const match = /^etoro:pos:(.+):open$/.exec(ref ?? "");
  return match?.[1] ?? null;
}

/** Book ticker per eToro position id from persisted or mapped `:open` fills. */
export function etoroOpenSymbolMapFromRows(
  rows: ReadonlyArray<
    Pick<BrokerTransactionRow, "Symbol"> & {
      "External Ref"?: string | null;
    }
  >,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of rows) {
    const posId = etoroPositionIdFromOpenRef(row["External Ref"]);
    const symbol = row.Symbol?.trim();
    if (posId && symbol) map.set(posId, symbol);
  }
  return map;
}

export type EtoroBreakdownOpenInput = {
  accountCurrency?: string;
  instruments?: Array<{
    instrumentId?: number;
    symbol?: string;
    positions?: Array<{
      positionId?: number;
      symbol?: string;
      instrumentId?: number;
      leverage?: number;
      direction?: string;
      units?: number;
      settlementType?: string;
      isin?: string;
      openRate?: number;
      openTime?: string;
      assetCurrency?: string;
      socialTradeId?: number;
    }>;
  }>;
};

export type EtoroLotCatalogMeta = {
  symbol?: string;
  displayName?: string;
  name?: string;
  isin?: string;
  assetType?: string;
  instrumentType?: string;
};

function lotFromBreakdownPosition(
  inst: NonNullable<EtoroBreakdownOpenInput["instruments"]>[number],
  pos: NonNullable<
    NonNullable<EtoroBreakdownOpenInput["instruments"]>[number]["positions"]
  >[number],
  catalog: { get(id: number): EtoroLotCatalogMeta | undefined } | undefined,
  accountCurrency?: string,
): EtoroApiOpenPosition {
  const catalogId = pos.instrumentId ?? inst.instrumentId;
  const meta = catalogId ? catalog?.get(catalogId) : undefined;
  return {
    positionId: pos.positionId ?? "",
    symbol: pos.symbol ?? inst.symbol ?? meta?.symbol ?? null,
    name: meta?.displayName ?? pos.symbol ?? inst.symbol ?? null,
    isin: pos.isin ?? meta?.isin ?? null,
    units: pos.units,
    openRate: pos.openRate,
    openTimestamp: pos.openTime,
    leverage: pos.leverage,
    settlementType: pos.settlementType,
    direction: pos.direction,
    assetType: meta?.assetType ?? meta?.instrumentType ?? null,
    currency: pos.assetCurrency ?? accountCurrency ?? "USD",
    socialTradeId: pos.socialTradeId ?? null,
  };
}

export function mapEtoroBreakdownOpens(
  breakdown: EtoroBreakdownOpenInput | null | undefined,
  catalog: { get(id: number): EtoroLotCatalogMeta | undefined },
  accountName: string,
  skipped: EtoroSkipCounts,
  options?: EtoroMapAccountOptions,
): {
  rows: BrokerTransactionRow[];
  openIds: Set<string>;
  openSymbols: Map<string, string>;
} {
  const rows: BrokerTransactionRow[] = [];
  const openIds = new Set<string>();
  for (const inst of breakdown?.instruments ?? []) {
    for (const pos of inst.positions ?? []) {
      const openRow = mapEtoroApiOpenPosition(
        lotFromBreakdownPosition(
          inst,
          pos,
          catalog,
          breakdown?.accountCurrency,
        ),
        accountName,
        skipped,
        options,
      );
      if (!openRow) continue;
      rows.push(openRow);
      const posId = String(pos.positionId ?? "").trim();
      if (posId) openIds.add(posId);
    }
  }
  return { rows, openIds, openSymbols: etoroOpenSymbolMapFromRows(rows) };
}

export function ingestibleOpenQty(
  breakdown: EtoroBreakdownOpenInput | null | undefined,
  catalog?: { get(id: number): EtoroLotCatalogMeta | undefined },
): number {
  let vendorQty = 0;
  for (const inst of breakdown?.instruments ?? []) {
    for (const pos of inst.positions ?? []) {
      const lot = lotFromBreakdownPosition(inst, pos, catalog);
      if (!etoroOpenFillIsPersistable(lot)) continue;
      vendorQty += Math.abs(Number(pos.units ?? 0));
    }
  }
  return vendorQty;
}

export function mapEtoroApiCashMove(
  move: EtoroApiCashMove,
  defaultAccount: string,
): BrokerTransactionRow | null {
  const date = isoDate(move.bookedOn);
  const amount = Math.abs(Number(move.amount));
  if (!date || !Number.isFinite(amount) || amount <= 0) return null;
  const currency = (move.currency ?? "USD").toUpperCase().slice(0, 3) || "USD";
  return {
    Date: date,
    Account: defaultAccount,
    Symbol: CASH_SYMBOL,
    Name: move.details || (move.kind === "deposit" ? "Deposit" : "Withdrawal"),
    Type: move.kind === "deposit" ? "Transfer In" : "Transfer Out",
    Qty: amount,
    Price: 1,
    Amount: amount,
    Fee: 0,
    Tax: 0,
    Currency: currency,
    "External Ref": etoroImportIdentity({
      kind: "cash",
      id: String(move.id ?? `${date}-${move.kind}`),
      cashKind: move.kind,
      date,
      amountMinor: Math.round(amount * 100),
    }),
  };
}

export function mapEtoroApiDividend(
  row: EtoroApiDividend,
  defaultAccount: string,
  skipped: EtoroSkipCounts,
): BrokerTransactionRow | null {
  const date = isoDate(row.bookedOn);
  const amount = Math.abs(Number(row.amount));
  const isin = parseOptionalIsin(row.isin ?? "") ?? "";
  const suggested = suggestCaptainTicker({
    symbol: row.symbol,
    isin,
    name: row.name,
  });
  const symbol = suggested || isin;
  if (!date || !Number.isFinite(amount) || amount <= 0 || !symbol) {
    bump(skipped, "unmapped");
    return null;
  }
  const currency = (row.currency ?? "USD").toUpperCase().slice(0, 3) || "USD";
  const positionId = String(row.positionId ?? `${symbol}-${date}`).trim();
  return {
    Date: date,
    Account: defaultAccount,
    Symbol: symbol,
    Name: (row.name || symbol).trim(),
    Type: "Dividend",
    Qty: 0,
    Price: undefined,
    Amount: amount,
    Fee: 0,
    Tax: 0,
    Currency: currency,
    ISIN: isin || undefined,
    "External Ref": etoroImportIdentity({
      kind: "div",
      id: positionId,
      date,
    }),
  };
}

export { emptyEtoroSkipCounts } from "@/lib/captain/import/parsers/etoro-identity-shared";

export type EtoroCashKind = "deposit" | "withdrawal" | "dividend";

export function classifyEtoroCashKind(
  raw: string | undefined,
): EtoroCashKind | null {
  const v = (raw ?? "").toLowerCase();
  if (v.includes("dividend")) return "dividend";
  if (v.includes("deposit")) return "deposit";
  if (v.includes("withdraw")) return "withdrawal";
  return null;
}

/** Next history minDate: walk one vendor window (< 1 year) further back. */
export const ETORO_HISTORY_WINDOW_DAYS = 364;
export const ETORO_HISTORY_FLOOR = "2015-01-01";

export function addUtcDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function etoroNextHistoryMinDate(input: {
  todayIso: string;
  cursorMinDate: string | Date | null;
}): string | null {
  const covered =
    etoroIsoDateOnly(input.cursorMinDate) ||
    etoroIsoDateOnly(input.todayIso) ||
    input.todayIso.slice(0, 10);
  if (covered <= ETORO_HISTORY_FLOOR) return null;
  const next = addUtcDays(covered, -ETORO_HISTORY_WINDOW_DAYS);
  return next < ETORO_HISTORY_FLOOR ? ETORO_HISTORY_FLOOR : next;
}

/** Latest vendor window (< 1 year) plus the stored older cursor, if any. */
export function etoroHistoryWindowsToFetch(input: {
  todayIso: string;
  cursorMinDate: string | Date | null;
}): string[] {
  const latest = etoroNextHistoryMinDate({
    todayIso: input.todayIso,
    cursorMinDate: null,
  });
  const stored = etoroIsoDateOnly(input.cursorMinDate);
  const windows: string[] = [];
  if (latest) windows.push(latest);
  if (stored && stored !== latest) windows.push(stored);
  return windows;
}

/**
 * Advance from the oldest **completed** history window.
 * Skip counts (unmapped/cfd) must not freeze backfill.
 * An unfinished window keeps the previous cursor (or that window).
 */
export function etoroHistoryCursorAfterFetch(input: {
  todayIso: string;
  previousCursor: string | Date | null;
  plannedWindows: string[];
  completedOldest: string | null;
}): string | null {
  const previous = etoroIsoDateOnly(input.previousCursor);
  const completed = etoroIsoDateOnly(input.completedOldest);
  if (!completed) return previous;
  const lastPlanned = input.plannedWindows[input.plannedWindows.length - 1];
  if (lastPlanned && completed === lastPlanned) {
    return (
      etoroNextHistoryMinDate({
        todayIso: input.todayIso,
        cursorMinDate: completed,
      }) ?? completed
    );
  }
  const doneAt = input.plannedWindows.indexOf(completed);
  if (doneAt >= 0) {
    return input.plannedWindows[doneAt + 1] ?? completed;
  }
  return previous ?? completed;
}

export const ETORO_HISTORY_PAGE_SIZE = 100;
/** Safety stop per window; the run deadline normally ends paging first. */
export const ETORO_HISTORY_MAX_PAGES_PER_WINDOW = 200;

export type EtoroHistoryWindowsFetch<T> = {
  trades: T[];
  completedOldest: string | null;
  partial: boolean;
  stoppedCode: string | null;
  stoppedMinDate: string | null;
};

/**
 * Page each history window (minDate → now) until the vendor returns a short
 * page. A window cut off by the deadline, page cap, or an error is partial and
 * never reported complete, so the cursor does not skip unfetched trades.
 */
export async function collectEtoroHistoryWindows<
  T extends { positionId?: unknown; closeTimestamp?: unknown },
>(input: {
  windows: string[];
  deadlineMs: number;
  fetchPage: (minDate: string, page: number, pageSize: number) => Promise<T[]>;
  now?: () => number;
  maxPagesPerWindow?: number;
  pageSize?: number;
}): Promise<EtoroHistoryWindowsFetch<T>> {
  const now = input.now ?? Date.now;
  const maxPages =
    input.maxPagesPerWindow ?? ETORO_HISTORY_MAX_PAGES_PER_WINDOW;
  const pageSize = input.pageSize ?? ETORO_HISTORY_PAGE_SIZE;
  const seen = new Set<string>();
  const trades: T[] = [];
  let completedOldest: string | null = null;
  const stop = (
    stoppedMinDate: string | null,
    stoppedCode: string | null,
  ): EtoroHistoryWindowsFetch<T> => ({
    trades,
    completedOldest,
    partial: true,
    stoppedCode,
    stoppedMinDate,
  });

  for (const minDate of input.windows) {
    if (now() >= input.deadlineMs) return stop(minDate, "DEADLINE");
    let windowComplete = false;
    try {
      for (let page = 1; page <= maxPages; page += 1) {
        if (now() >= input.deadlineMs) return stop(minDate, "DEADLINE");
        const chunk = await input.fetchPage(minDate, page, pageSize);
        for (const row of chunk) {
          const key = `${String(row.positionId ?? "")}:${String(row.closeTimestamp ?? "")}`;
          if (seen.has(key)) continue;
          seen.add(key);
          trades.push(row);
        }
        if (chunk.length < pageSize) {
          windowComplete = true;
          break;
        }
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : "ETORO_HTTP_500";
      if (completedOldest || trades.length > 0 || code === "ETORO_HTTP_429") {
        return stop(minDate, code);
      }
      throw err;
    }
    if (!windowComplete) return stop(minDate, "PAGE_CAP");
    completedOldest = minDate;
  }
  return {
    trades,
    completedOldest,
    partial: now() >= input.deadlineMs,
    stoppedCode: null,
    stoppedMinDate: null,
  };
}
