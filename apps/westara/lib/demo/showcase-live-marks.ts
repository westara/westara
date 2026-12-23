/**
 * Replace the cent-exact book marks with stored closes.
 * Quantity is the target value divided by the latest close on or before
 * the showcase date. Lot prices are real closes on or before the buy date.
 * A later bar is never used as an earlier price. Cash bookings stay put.
 */

import { priceHistoryStorageSymbol } from "@/lib/captain/pricing/price-lookup-shared";

import type { ShowcaseHolding, ShowcaseLog } from "./showcase-tenant-types";

export type ShowcaseClose = { date: string; close: number };

export type ShowcaseCloseRow = {
  symbol: string;
  asset_class: string;
  price_date: string;
  close: string;
};

export type ShowcaseLiveLot = {
  type: ShowcaseLog["transactionType"];
  date: string;
  price: number;
  quantity: number;
  amountCents: number;
};

export type ShowcaseLiveMark = {
  key: string;
  symbol: string;
  bookPrice: number;
  close: number;
  closeDate: string;
  quantity: number;
  valueCents: number;
  costCents: number;
  gainPct: number | null;
  lots: ShowcaseLiveLot[];
};

const QTY_SCALE = 1e8;

export function indexShowcaseCloses(
  rows: readonly { symbol: string; date: string; close: number }[],
): Map<string, ShowcaseClose[]> {
  const bySymbol = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (!Number.isFinite(row.close) || row.close <= 0) continue;
    const date = row.date.slice(0, 10);
    const dates = bySymbol.get(row.symbol) ?? new Map<string, number>();
    dates.set(date, row.close);
    bySymbol.set(row.symbol, dates);
  }
  const out = new Map<string, ShowcaseClose[]>();
  for (const [symbol, dates] of bySymbol) {
    const bars = [...dates.entries()]
      .map(([date, close]) => ({ date, close }))
      .sort((left, right) => left.date.localeCompare(right.date));
    out.set(symbol, bars);
  }
  return out;
}

export function showcaseClosesFromRows(
  instruments: readonly { storageSymbol: string; assetClass: string }[],
  rows: readonly ShowcaseCloseRow[],
): Map<string, ShowcaseClose[]> {
  const wanted = new Set(
    instruments.map((row) => `${row.storageSymbol}|${row.assetClass}`),
  );
  return indexShowcaseCloses(
    rows
      .filter((row) => wanted.has(`${row.symbol}|${row.asset_class}`))
      .map((row) => ({
        symbol: row.symbol,
        date: row.price_date.slice(0, 10),
        close: Number(row.close),
      })),
  );
}

/** Last stored close on or before `date`. Later bars are ignored. */
export function latestCloseOnOrBefore(
  bars: readonly ShowcaseClose[],
  date: string,
): ShowcaseClose | null {
  let lo = 0;
  let hi = bars.length - 1;
  let found: ShowcaseClose | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const bar = bars[mid];
    if (!bar) break;
    if (bar.date <= date) {
      found = bar;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Quantity at 8 decimals whose rounded euro value is `valueCents` at this close. */
export function fitQuantityForClose(valueCents: number, close: number): number {
  const price = Number(close.toFixed(6));
  if (!(price > 0) || !Number.isInteger(valueCents)) {
    throw new Error("Showcase close cannot price the holding");
  }
  const productAt = (units: number) =>
    Math.round((units / QTY_SCALE) * price * 100);
  const estimate = Math.max(
    1,
    Math.round((valueCents / (price * 100)) * QTY_SCALE),
  );
  const step = Math.max(1, Math.ceil(QTY_SCALE / (price * 100)));
  const span = step * 4;
  for (let delta = 0; delta <= span; delta += 1) {
    for (const units of [estimate + delta, estimate - delta]) {
      if (units > 0 && productAt(units) === valueCents)
        return units / QTY_SCALE;
    }
  }
  throw new Error(`Showcase close ${price} cannot hit ${valueCents} cents`);
}

function countsTowardQty(row: ShowcaseLog): boolean {
  return (
    row.transactionType === "buy" ||
    row.transactionType === "sell" ||
    row.transactionType === "opening_balance"
  );
}

function signedUnits(row: ShowcaseLog): number {
  const units = Math.round(row.quantity * QTY_SCALE);
  return row.transactionType === "sell" ? -units : units;
}

function rescaleLots(lots: readonly ShowcaseLog[], targetQty: number): void {
  const counted = lots.filter(countsTowardQty);
  const old = counted.reduce((sum, row) => sum + signedUnits(row), 0);
  const target = Math.round(targetQty * QTY_SCALE);
  if (old === 0) {
    throw new Error("Showcase lot has no quantity to reprice");
  }
  let used = 0;
  for (let index = 0; index < counted.length; index += 1) {
    const row = counted[index];
    if (!row) continue;
    const sign = row.transactionType === "sell" ? -1 : 1;
    if (index === counted.length - 1) {
      const remain = target - used;
      if ((sign === 1 && remain < 0) || (sign === -1 && remain > 0)) {
        throw new Error("Showcase lot scale ran out of quantity");
      }
      row.quantity = Math.abs(remain) / QTY_SCALE;
      used += remain;
      continue;
    }
    const current = Math.round(row.quantity * QTY_SCALE);
    const next = Math.max(0, Math.round((current * target) / old));
    row.quantity = next / QTY_SCALE;
    used += sign * next;
  }
  if (used !== target) {
    throw new Error("Showcase lot scale missed the target quantity");
  }
}

function costBasisCents(lots: readonly ShowcaseLog[]): number {
  const ordered = lots
    .filter(countsTowardQty)
    .slice()
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) || left.id.localeCompare(right.id),
    );
  let qty = 0;
  let cost = 0;
  for (const row of ordered) {
    if (row.transactionType === "sell") {
      if (qty <= 1e-12) continue;
      const removed = Math.min(cost, Math.round((cost * row.quantity) / qty));
      cost -= removed;
      qty -= row.quantity;
      if (qty < 1e-10) {
        qty = 0;
        cost = 0;
      }
      continue;
    }
    cost += row.amountCents;
    qty += row.quantity;
  }
  return Math.max(0, Math.round(cost));
}

function priceOf(close: number): number {
  return Number(close.toFixed(6));
}

/**
 * Point a lot at the earliest stored close when the buy date is before the
 * series. The lot date moves to that bar. A later close is not written onto
 * the earlier date.
 */
function closeForLot(
  bars: readonly ShowcaseClose[],
  date: string,
  asOf: string,
): { date: string; price: number } | null {
  const onOrBefore = latestCloseOnOrBefore(bars, date);
  if (onOrBefore) return { date, price: priceOf(onOrBefore.close) };
  const first = bars.find((bar) => bar.date <= asOf);
  if (!first) return null;
  return { date: first.date, price: priceOf(first.close) };
}

export function applyShowcaseLiveMarks(
  holdings: ShowcaseHolding[],
  logbook: ShowcaseLog[],
  closes: ReadonlyMap<string, readonly ShowcaseClose[]>,
  asOf: string,
): ShowcaseLiveMark[] {
  const resolved: { holding: ShowcaseHolding; latest: ShowcaseClose }[] = [];
  const missing: string[] = [];
  for (const holding of holdings) {
    // Report NAV is the mark. A Fonds row has no shared price bar.
    if (holding.quoteMode === "statement") continue;
    const storage = priceHistoryStorageSymbol(holding);
    const latest = latestCloseOnOrBefore(closes.get(storage) ?? [], asOf);
    if (!latest) missing.push(holding.key);
    else resolved.push({ holding, latest });
  }
  if (missing.length > 0) {
    throw new Error(
      `Showcase live marks have no close for ${missing.join(", ")}`,
    );
  }
  const marks: ShowcaseLiveMark[] = [];
  for (const { holding, latest } of resolved) {
    const storage = priceHistoryStorageSymbol(holding);
    const bars = closes.get(storage) ?? [];
    const bookPrice = holding.price;
    const price = priceOf(latest.close);
    const quantity = fitQuantityForClose(holding.valueCents, price);
    const lots = logbook.filter(
      (row) =>
        row.accountKey === holding.accountKey && row.symbol === holding.symbol,
    );
    const counted = lots.filter(countsTowardQty);
    for (const row of counted) {
      const bar = closeForLot(bars, row.date, asOf);
      if (!bar) {
        throw new Error(`Showcase ${holding.key} lot ${row.date} has no close`);
      }
      row.date = bar.date;
      row.price = bar.price;
    }
    rescaleLots(counted, quantity);
    for (const row of counted) {
      const bar = closeForLot(bars, row.date, asOf);
      if (!bar || row.price == null) {
        throw new Error(`Showcase ${holding.key} lot ${row.date} has no close`);
      }
      row.price = bar.price;
      row.amountCents = Math.round(row.quantity * row.price * 100);
    }
    for (const row of lots) {
      if (row.transactionType === "dividend") row.quantity = quantity;
    }
    const costCents = costBasisCents(counted);
    holding.quantity = quantity;
    holding.price = price;
    holding.costCents = costCents;
    const product = Math.round(quantity * price * 100);
    if (product !== holding.valueCents) {
      throw new Error(`Showcase ${holding.key} live mark missed its value`);
    }
    const logged = counted.reduce((sum, row) => sum + signedUnits(row), 0);
    if (logged !== Math.round(quantity * QTY_SCALE)) {
      throw new Error(`Showcase ${holding.key} live lots missed its quantity`);
    }
    marks.push({
      key: holding.key,
      symbol: holding.symbol,
      bookPrice,
      close: price,
      closeDate: latest.date,
      quantity,
      valueCents: holding.valueCents,
      costCents,
      gainPct:
        costCents > 0
          ? ((holding.valueCents - costCents) / costCents) * 100
          : null,
      lots: counted
        .slice()
        .sort(
          (left, right) =>
            left.date.localeCompare(right.date) ||
            left.id.localeCompare(right.id),
        )
        .map((row) => ({
          type: row.transactionType,
          date: row.date,
          price: row.price ?? price,
          quantity: row.quantity,
          amountCents: row.amountCents,
        })),
    });
  }
  return marks;
}

/** Wider than the mild mix, so a close revision fails the seed loudly. */
export const SHOWCASE_CRYPTO_GAIN_MIN_PCT = -10;
export const SHOWCASE_CRYPTO_GAIN_MAX_PCT = 18;

const SHOWCASE_CRYPTO_MARK_KEYS = ["btc", "eth", "btcExchange", "xbt"] as const;

/**
 * Each crypto row's unrealized gain must stay in the band. Equity marks
 * are ignored. A missing row fails the same way as a drifted close.
 */
export function assertShowcaseCryptoGainsInBand(
  marks: readonly ShowcaseLiveMark[],
): void {
  const byKey = new Map(marks.map((row) => [row.key, row]));
  const present = SHOWCASE_CRYPTO_MARK_KEYS.filter((key) => byKey.has(key));
  if (present.length === 0) return;
  for (const key of present) {
    const gain = byKey.get(key)?.gainPct;
    if (
      gain == null ||
      gain < SHOWCASE_CRYPTO_GAIN_MIN_PCT ||
      gain > SHOWCASE_CRYPTO_GAIN_MAX_PCT
    ) {
      const shown = gain == null ? "n/a" : gain.toFixed(2);
      throw new Error(
        `Showcase ${key} gain ${shown}% is outside ${SHOWCASE_CRYPTO_GAIN_MIN_PCT} to ${SHOWCASE_CRYPTO_GAIN_MAX_PCT}`,
      );
    }
  }
}

/** The book used one ratio for every position. Live costs must not. */
export function assertShowcaseGainsVary(
  marks: readonly ShowcaseLiveMark[],
): void {
  if (marks.length < 2) return;
  const flat = marks.every(
    (row) => row.costCents === Math.round(row.valueCents * 0.82),
  );
  if (flat) throw new Error("Showcase costs are still a flat 0.82 of value");
  const gains = marks
    .map((row) => row.gainPct)
    .filter((row): row is number => row != null);
  const spread = Math.max(...gains) - Math.min(...gains);
  if (spread < 1) {
    throw new Error(`Showcase gains only span ${spread.toFixed(2)} points`);
  }
}

export function formatShowcaseLiveMark(mark: ShowcaseLiveMark): string[] {
  const gain = mark.gainPct == null ? "n/a" : mark.gainPct.toFixed(2);
  const lines = [
    `holding key=${mark.key} symbol=${mark.symbol} book_price=${mark.bookPrice.toFixed(6)} close=${mark.close.toFixed(6)} close_date=${mark.closeDate} qty=${mark.quantity.toFixed(8)} value_cents=${mark.valueCents} cost_cents=${mark.costCents} gain_pct=${gain}`,
  ];
  for (const lot of mark.lots) {
    if (lot.type !== "buy" && lot.type !== "opening_balance") continue;
    lines.push(
      `lot key=${mark.key} type=${lot.type} date=${lot.date} price=${lot.price.toFixed(6)} qty=${lot.quantity.toFixed(8)} amount_cents=${lot.amountCents}`,
    );
  }
  return lines;
}
