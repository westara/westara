import {
  DEFAULT_FORMAT_LOCALE,
  formatQty,
} from "@/lib/captain/core/formatters";
import type {
  ParsedTransaction,
  TransactionType,
} from "@/lib/captain/core/types";
import { POSITION_QTY_EPSILON } from "@/lib/captain/ledger/constants";
import type { LedgerPositionEvent } from "@/lib/captain/ledger/types";

export const STOCK_SPLIT_NOTES_PREFIX = "stock_split:";

const AMOUNT_MATCH_TOLERANCE = 0.05;
const QTY_EPSILON = 1e-6;

export type StockSplitRatio = {
  fromQty: number;
  toQty: number;
};

export type StockSplitPair<T> = {
  out: T;
  in: T;
  fromQty: number;
  toQty: number;
};

function qtyMagnitude(value: number): number {
  return Math.abs(value);
}

function isIntegerRatio(value: number): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  return Math.abs(value - Math.round(value)) < 0.001;
}

function amountsLikelyMatch(a: number, b: number): boolean {
  const left = Math.abs(a);
  const right = Math.abs(b);
  if (left <= 0 && right <= 0) return true;
  if (left <= 0 || right <= 0) return true;
  const denom = Math.max(left, right);
  return Math.abs(left - right) / denom <= AMOUNT_MATCH_TOLERANCE;
}

/** Detect broker depot transfer pairs that represent a forward or reverse stock split. */
export function detectStockSplitRatio(
  outQty: number,
  inQty: number,
): StockSplitRatio | null {
  const from = qtyMagnitude(outQty);
  const to = qtyMagnitude(inQty);
  if (from <= QTY_EPSILON || to <= QTY_EPSILON) return null;

  if (to > from) {
    const ratio = to / from;
    if (ratio >= 2 && isIntegerRatio(ratio)) {
      return { fromQty: from, toQty: to };
    }
    return null;
  }

  if (from > to) {
    const inverse = from / to;
    if (inverse >= 2 && isIntegerRatio(inverse)) {
      return { fromQty: from, toQty: to };
    }
  }

  return null;
}

export function formatStockSplitNotes(fromQty: number, toQty: number): string {
  return `${STOCK_SPLIT_NOTES_PREFIX}${fromQty}:${toQty}`;
}

export function parseStockSplitNotes(
  notes?: string | null,
): StockSplitRatio | null {
  const trimmed = notes?.trim();
  if (!trimmed?.startsWith(STOCK_SPLIT_NOTES_PREFIX)) return null;
  const body = trimmed.slice(STOCK_SPLIT_NOTES_PREFIX.length);
  const [fromRaw, toRaw] = body.split(":");
  const fromQty = Number(fromRaw);
  const toQty = Number(toRaw);
  if (
    !Number.isFinite(fromQty) ||
    !Number.isFinite(toQty) ||
    fromQty <= 0 ||
    toQty <= 0 ||
    fromQty === toQty
  ) {
    return null;
  }
  return { fromQty, toQty };
}

export type StockSplitValidationCode =
  | "INVALID_STOCK_SPLIT_NOTES"
  | "INVALID_STOCK_SPLIT_QTY"
  | "INVALID_STOCK_SPLIT_AMOUNT";

const STOCK_SPLIT_QTY_MATCH_EPSILON = 1e-6;

/** Server-side guard — fleet replay ignores splits without valid notes. */
export function validateStockSplitTransaction(input: {
  quantity: number;
  notes?: string | null;
  amountEur?: number;
}):
  | { ok: true; ratio: StockSplitRatio }
  | { ok: false; code: StockSplitValidationCode } {
  const ratio = parseStockSplitNotes(input.notes);
  if (!ratio) {
    return { ok: false, code: "INVALID_STOCK_SPLIT_NOTES" };
  }

  const qty = Math.abs(input.quantity);
  if (Math.abs(qty - ratio.toQty) > STOCK_SPLIT_QTY_MATCH_EPSILON) {
    return { ok: false, code: "INVALID_STOCK_SPLIT_QTY" };
  }

  if (
    input.amountEur != null &&
    Math.abs(input.amountEur) > STOCK_SPLIT_QTY_MATCH_EPSILON
  ) {
    return { ok: false, code: "INVALID_STOCK_SPLIT_AMOUNT" };
  }

  return { ok: true, ratio };
}

export function formatStockSplitRatioLabel(
  fromQty: number,
  toQty: number,
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  if (toQty > fromQty) {
    const ratio = toQty / fromQty;
    if (isIntegerRatio(ratio)) return `${Math.round(ratio)}:1 split`;
  }
  if (fromQty > toQty) {
    const inverse = fromQty / toQty;
    if (isIntegerRatio(inverse))
      return `1:${Math.round(inverse)} reverse split`;
  }
  return `${formatStockSplitQty(fromQty, formatLocale)} → ${formatStockSplitQty(toQty, formatLocale)}`;
}

export function formatStockSplitQty(
  value: number,
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  const abs = Math.abs(value);
  if (!Number.isFinite(abs)) return "—";
  if (Number.isInteger(abs)) return String(abs);
  return formatQty(abs, formatLocale);
}

export function formatStockSplitQuantityDisplay(input: {
  notes?: string | null;
  quantity?: number | null;
  formatLocale?: string;
}): string {
  const locale = input.formatLocale ?? DEFAULT_FORMAT_LOCALE;
  const parsed = parseStockSplitNotes(input.notes);
  if (parsed) {
    return `${formatStockSplitQty(parsed.fromQty, locale)} → ${formatStockSplitQty(parsed.toQty, locale)}`;
  }
  if (input.quantity != null && Number.isFinite(input.quantity)) {
    return formatStockSplitQty(input.quantity, locale);
  }
  return "—";
}

export function stockSplitSummary(input: {
  notes?: string | null;
  quantity?: number | null;
  name?: string | null;
  symbol?: string;
  formatLocale?: string;
}): string {
  const parsed = parseStockSplitNotes(input.notes);
  const label = input.name?.trim() || input.symbol?.trim() || "Position";
  if (parsed) {
    return `${label} · ${formatStockSplitRatioLabel(parsed.fromQty, parsed.toQty, input.formatLocale)}`;
  }
  return `${label} · Stock split`;
}

type SplitLegLike = {
  transactionType: string;
  transactionDate: string;
  symbol?: string;
  quantity: number;
  amountEur?: number;
  amount?: number;
};

function splitGroupKey(leg: SplitLegLike, accountKey: string): string {
  const symbol = leg.symbol?.trim().toUpperCase() || "*";
  return `${leg.transactionDate}|${accountKey}|${symbol}`;
}

function amountForLeg(leg: SplitLegLike): number {
  if (leg.amountEur != null && Number.isFinite(leg.amountEur)) {
    return Math.abs(leg.amountEur);
  }
  if (leg.amount != null && Number.isFinite(leg.amount)) {
    return Math.abs(leg.amount);
  }
  return 0;
}

export function findStockSplitPairs<T extends SplitLegLike>(input: {
  legs: T[];
  accountKey: (leg: T) => string;
}): StockSplitPair<T>[] {
  const byGroup = new Map<string, T[]>();
  for (const leg of input.legs) {
    const key = splitGroupKey(leg, input.accountKey(leg));
    const bucket = byGroup.get(key) ?? [];
    bucket.push(leg);
    byGroup.set(key, bucket);
  }

  const pairs: StockSplitPair<T>[] = [];
  const used = new Set<T>();

  for (const group of byGroup.values()) {
    const outs = group.filter(
      (row) => row.transactionType === "transfer_out" && !used.has(row),
    );
    const ins = group.filter(
      (row) => row.transactionType === "transfer_in" && !used.has(row),
    );

    for (const out of outs) {
      let best: StockSplitPair<T> | null = null;
      for (const inn of ins) {
        if (used.has(inn)) continue;
        const ratio = detectStockSplitRatio(out.quantity, inn.quantity);
        if (!ratio) continue;
        if (!amountsLikelyMatch(amountForLeg(out), amountForLeg(inn))) continue;
        best = { out, in: inn, fromQty: ratio.fromQty, toQty: ratio.toQty };
        break;
      }
      if (!best) continue;
      used.add(best.out);
      used.add(best.in);
      pairs.push(best);
    }
  }

  return pairs;
}

export function applyStockSplitToPosition(
  position: {
    quantity: number;
    avgCost: number | null;
    avgCostBase: number | null;
  },
  ratio: StockSplitRatio,
): typeof position {
  if (position.quantity <= POSITION_QTY_EPSILON) return position;

  const factor = ratio.toQty / ratio.fromQty;
  if (!Number.isFinite(factor) || factor <= 0) return position;

  const quantity = position.quantity * factor;
  const avgCost =
    position.avgCost != null ? position.avgCost / factor : position.avgCost;
  const avgCostBase =
    position.avgCostBase != null
      ? position.avgCostBase / factor
      : position.avgCostBase;

  return { quantity, avgCost, avgCostBase };
}

/**
 * Unpaired receives apply before spends on the same timestamp so FIFO does
 * not clip a real out (watch-only BTC). Split in/out pairs are collapsed
 * before this rank is used.
 */
export function ledgerEventTypeRank(transactionType: string): number {
  switch (transactionType) {
    case "transfer_in":
      return 10;
    case "stock_split":
      return 20;
    case "transfer_out":
      return 30;
    default:
      return 50;
  }
}

function stockSplitVirtualEvent(
  pair: StockSplitPair<LedgerPositionEvent>,
): LedgerPositionEvent {
  return {
    transactionType: "stock_split",
    quantity: pair.toQty,
    price: null,
    amountEur: 0,
    fee: 0,
    transactionDate: pair.out.transactionDate,
    createdAt: pair.out.createdAt ?? pair.in.createdAt ?? null,
    notes: formatStockSplitNotes(pair.fromQty, pair.toQty),
  };
}

/** Collapse transfer in/out pairs and sort for deterministic replay. */
export function normalizeLedgerEventsForReplay(
  events: LedgerPositionEvent[],
): LedgerPositionEvent[] {
  const passthrough: LedgerPositionEvent[] = [];
  const pairCandidates: LedgerPositionEvent[] = [];

  for (const event of events) {
    if (
      event.transactionType === "transfer_in" ||
      event.transactionType === "transfer_out"
    ) {
      pairCandidates.push(event);
      continue;
    }
    passthrough.push(event);
  }

  const pairs = findStockSplitPairs({
    legs: pairCandidates,
    accountKey: () => "*",
  });
  const absorbed = new Set<LedgerPositionEvent>();
  for (const pair of pairs) {
    absorbed.add(pair.out);
    absorbed.add(pair.in);
  }

  const normalized: LedgerPositionEvent[] = [
    ...passthrough,
    ...pairCandidates.filter((event) => !absorbed.has(event)),
    ...pairs.map(stockSplitVirtualEvent),
  ];

  return [...normalized].sort((a, b) =>
    ledgerEventSortKey(a).localeCompare(ledgerEventSortKey(b)),
  );
}

/** Stable YYYY-MM-DD for chronological replay (Date.toString() sorts incorrectly). */
export function normalizeLedgerEventDate(
  value: string | Date | null | undefined,
): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  const trimmed = value?.trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return trimmed;
}

export function ledgerEventSortKey(event: LedgerPositionEvent): string {
  const created =
    event.createdAt instanceof Date
      ? event.createdAt.toISOString()
      : (event.createdAt ?? "");
  const rank = String(ledgerEventTypeRank(event.transactionType)).padStart(
    2,
    "0",
  );
  return `${normalizeLedgerEventDate(event.transactionDate)}|${created}|${rank}`;
}

export function collapseStockSplitPairsInTransactions(
  transactions: ParsedTransaction[],
): {
  transactions: ParsedTransaction[];
  collapsedCount: number;
  absorbedRows: Set<number>;
} {
  const pairs = findStockSplitPairs({
    legs: transactions,
    accountKey: (tx) => tx.accountName.trim().toLowerCase(),
  });

  if (pairs.length === 0) {
    return { transactions, collapsedCount: 0, absorbedRows: new Set() };
  }

  const absorbedRows = new Set<number>();
  const replacements = new Map<number, ParsedTransaction>();

  for (const pair of pairs) {
    const keepRow = Math.min(pair.out.row, pair.in.row);
    absorbedRows.add(pair.out.row);
    absorbedRows.add(pair.in.row);

    const template = pair.in.row <= pair.out.row ? pair.in : pair.out;
    replacements.set(keepRow, {
      ...template,
      row: keepRow,
      transactionType: "stock_split" as TransactionType,
      quantity: pair.toQty,
      price: undefined,
      amount: 0,
      amountEur: 0,
      fee: 0,
      tax: 0,
      notes: formatStockSplitNotes(pair.fromQty, pair.toQty),
      importHash: transactionImportHashForSplit({
        date: template.transactionDate,
        account: template.accountName,
        symbol: template.symbol,
        fromQty: pair.fromQty,
        toQty: pair.toQty,
      }),
    });
  }

  const next: ParsedTransaction[] = [];
  const inserted = new Set<number>();

  for (const tx of transactions) {
    if (absorbedRows.has(tx.row)) {
      const replacement = replacements.get(tx.row);
      if (replacement && !inserted.has(replacement.row)) {
        next.push(replacement);
        inserted.add(replacement.row);
      }
      continue;
    }
    next.push(tx);
  }

  return {
    transactions: next,
    collapsedCount: pairs.length,
    absorbedRows,
  };
}

export function transactionImportHashForSplit(input: {
  date: string;
  account: string;
  symbol: string;
  fromQty: number;
  toQty: number;
}): string {
  const payload = [
    input.date,
    input.account,
    input.symbol,
    "stock_split",
    String(input.fromQty),
    String(input.toQty),
  ].join("|");
  // Client-safe deterministic hash substitute — import-parser re-hashes on server commit.
  return `split:${payload}`;
}

export function isStockSplitTransactionType(transactionType: string): boolean {
  return transactionType === "stock_split";
}
