/** Client-safe treasury AUM breakdown (cash · BTC · equities). */

import { classifyHoldingBucket } from "@/lib/captain/holdings/holding-bucket-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

/** ISO codes commonly used as cash instrument symbols (not the generic "CASH"). */
const CASH_CURRENCY_SYMBOLS = new Set(["EUR", "USD", "CHF", "GBP"]);

export type TreasuryBreakdown = {
  totalAum: number;
  cashValue: number;
  btcValue: number;
  /** BLAKE2b XBT (`BTCB2`). Zero when the book has none. */
  xbtValue: number;
  equitiesValue: number;
  /** Signed liability total (credit_card accounts). Not in cash or securities. */
  debtValue: number;
  cashPct: number;
  btcPct: number;
  xbtPct: number;
  equitiesPct: number;
  /**
   * Distinct ISO currencies in cash holdings (positive value), sorted.
   * Used for smart Cash / EUR / USD labels on Bridge.
   */
  cashCurrencies: string[];
  /**
   * Latest cash position activity date (ISO YYYY-MM-DD).
   * Populated from Fleet cash row dates (opening_balance / transfer / buy via
   * resolveFleetRowAsOfDate) — Bridge “as of” for cash on hand.
   */
  cashAsOfDate: string | null;
  /**
   * Report funds (Finanzwerte, priced from a statement) in base. Outside
   * `totalAum` and the percents, which stay on the quoted book Tag uses.
   * Anlagen counts them (2026-12-21). Absent is zero.
   */
  statementFundValue?: number;
  /** Strategien Endwert in base. Outside `totalAum`. Anlagen counts it. */
  statementSleeveValue?: number;
};

export type TreasuryHoldingRow = {
  symbol: string;
  assetClass: string;
  marketValue: number | null;
  /** Native currency of the holding (preferred for cash labels). */
  currency?: string | null;
  /** Latest cash activity / opening balance date (ISO). */
  lastPurchaseDate?: string | null;
  /**
   * Account type for the holding's host. Credit cards are debt regardless of
   * asset class; never infer debt from assetClass "other" alone.
   */
  accountType?: string | null;
};

export type TreasuryBucket = "cash" | "btc" | "xbt" | "equities" | "debt";

export type ComputeTreasuryBreakdownOptions = {
  /**
   * Portfolio reporting currency. Used when cash has value but no ISO codes
   * can be resolved from holdings (generic CASH symbol, missing currency).
   */
  baseCurrency?: string;
};

/** Normalize a free-text currency token to a 3-letter ISO code, or null. */
export function normalizeIsoCurrencyCode(
  value: string | null | undefined,
): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  if (/^[A-Z]{3}$/.test(code) && code !== "CASH") return code;
  return null;
}

/** Resolve an ISO currency code for a cash treasury row, or null if unknown. */
export function resolveCashCurrencyCode(row: {
  symbol: string;
  currency?: string | null;
}): string | null {
  const fromCurrency = normalizeIsoCurrencyCode(row.currency);
  if (fromCurrency) return fromCurrency;
  const sym = row.symbol.trim().toUpperCase();
  if (CASH_CURRENCY_SYMBOLS.has(sym)) return sym;
  return null;
}

/** Distinct sorted cash currencies from positive-value cash rows. */
export function collectCashCurrencies(rows: TreasuryHoldingRow[]): string[] {
  const codes = new Set<string>();
  for (const row of rows) {
    if (classifyHoldingBucket(row) !== "cash") continue;
    if ((row.marketValue ?? 0) <= 0) continue;
    const code = resolveCashCurrencyCode(row);
    if (code) codes.add(code);
  }
  return [...codes].sort();
}

/**
 * When cash has value but no ISO codes resolved, fall back to portfolio base.
 * Keeps smart labels useful for generic "CASH" instruments.
 */
export function withCashCurrencyFallback(
  currencies: string[],
  cashValue: number,
  baseCurrency?: string | null,
): string[] {
  if (currencies.length > 0 || cashValue <= 0) return currencies;
  const base = normalizeIsoCurrencyCode(baseCurrency);
  return base ? [base] : currencies;
}

/**
 * Smart liquidity label for Bridge allocation / KPI.
 * - one currency → `EUR`
 * - two–four → `Cash · EUR, USD` (generic word is i18n-ready)
 * - five+ → `Cash (5)`
 * - none known → generic only
 */
export function formatCashTreasuryLabel(
  currencies: string[],
  genericLabel = "Cash",
): string {
  const [only, ...rest] = currencies;
  if (!only) return genericLabel;
  if (rest.length === 0) return only;
  if (currencies.length <= 4) {
    return `${genericLabel} · ${currencies.join(", ")}`;
  }
  return `${genericLabel} (${currencies.length})`;
}

/**
 * Compact word for sticky bar / dense chrome.
 * Single currency → code; multi or unknown → generic (no list).
 */
export function formatCashTreasuryLabelCompact(
  currencies: string[],
  genericLabel = "Cash",
): string {
  if (currencies.length === 1) return currencies[0] ?? genericLabel;
  return genericLabel;
}

/**
 * Envelope / PDF phrase "Cash on hand" with optional currency clarity.
 * - none → Cash on hand
 * - one → Cash on hand (EUR)
 * - two–four → Cash on hand · EUR, USD
 * - five+ → Cash on hand (5)
 */
export function formatCashOnHandLabel(
  currencies: string[],
  genericLabel = "Cash on hand",
): string {
  if (currencies.length === 0) return genericLabel;
  if (currencies.length === 1) {
    return `${genericLabel} (${currencies[0]})`;
  }
  if (currencies.length <= 4) {
    return `${genericLabel} · ${currencies.join(", ")}`;
  }
  return `${genericLabel} (${currencies.length})`;
}

/**
 * Cash / debt / BTC / equities for treasury AUM.
 * Debt and cash come from {@link classifyHoldingBucket}; BTC is by symbol.
 * Non-card "other" lands in equities (securities sleeve).
 */
export function classifyTreasuryBucket(
  row: TreasuryHoldingRow,
): TreasuryBucket {
  const bucket = classifyHoldingBucket(row);
  if (bucket === "debt") return "debt";
  if (bucket === "cash") return "cash";
  if (isBtcSymbol(row.symbol)) return "btc";
  if (isXbtForkSymbol(row.symbol)) return "xbt";
  return "equities";
}

export type AssetClassAllocation = {
  total: number;
  cashValue: number;
  securitiesValue: number;
  bitcoinValue: number;
  xbtValue: number;
  /** Signed credit-card liabilities. Excluded from cash and securities. */
  debtValue: number;
  /** 1 decimal. The points sum to 100 when the book is positive. */
  cashPct: number;
  securitiesPct: number;
  bitcoinPct: number;
  xbtPct: number;
};

/**
 * Largest-remainder percents at `decimals` places. Positive weights only.
 * Ties keep the earlier index, so securities wins a shared remainder before
 * cash, then Bitcoin, when callers pass that order.
 */
export function largestRemainderPercents(
  weights: readonly number[],
  decimals = 1,
): number[] {
  const scale = 10 ** decimals;
  const safe = weights.map((value) =>
    Number.isFinite(value) && value > 0 ? value : 0,
  );
  const total = safe.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return safe.map(() => 0);
  const target = 100 * scale;
  const exact = safe.map((value) => (value / total) * target);
  const base = exact.map((value) => Math.floor(value + 1e-9));
  let leftover = target - base.reduce((sum, value) => sum + value, 0);
  if (leftover < 0) leftover = 0;
  const ranked = exact
    .map((value, index) => ({
      index,
      frac: value - Math.floor(value + 1e-9),
    }))
    .filter((item) => (safe[item.index] ?? 0) > 0)
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (let step = 0; step < leftover; step += 1) {
    const pick = ranked[step % ranked.length];
    if (!pick) break;
    const current = base[pick.index] ?? 0;
    base[pick.index] = current + 1;
  }
  return base.map((value) => value / scale);
}

/** Same remainder order the bar, the Konten ring, and Übersicht share. */
export function allocationBucketPercents(buckets: {
  securities: number;
  cash: number;
  bitcoin: number;
  xbt?: number;
}): {
  securitiesPct: number;
  cashPct: number;
  bitcoinPct: number;
  xbtPct: number;
} {
  const xbt = buckets.xbt ?? 0;
  if (!(xbt > 0)) {
    const [securitiesPct, cashPct, bitcoinPct] = largestRemainderPercents([
      buckets.securities,
      buckets.cash,
      buckets.bitcoin,
    ]);
    return {
      securitiesPct: securitiesPct ?? 0,
      cashPct: cashPct ?? 0,
      bitcoinPct: bitcoinPct ?? 0,
      xbtPct: 0,
    };
  }
  const [securitiesPct, cashPct, bitcoinPct, xbtPct] = largestRemainderPercents(
    [buckets.securities, buckets.cash, buckets.bitcoin, xbt],
  );
  return {
    securitiesPct: securitiesPct ?? 0,
    cashPct: cashPct ?? 0,
    bitcoinPct: bitcoinPct ?? 0,
    xbtPct: xbtPct ?? 0,
  };
}

/**
 * One asset-class allocation for the sticky bar, Konten ring, and Übersicht.
 * Securities are the residual of `totalAum` so the book total does not move.
 * Sachwerte are not a bucket here.
 */
export function allocateAssetClasses(
  rows: readonly TreasuryHoldingRow[],
  totalAum?: number,
): AssetClassAllocation {
  const total =
    totalAum ?? rows.reduce((sum, row) => sum + (row.marketValue ?? 0), 0);
  let cashValue = 0;
  let bitcoinValue = 0;
  let xbtValue = 0;
  let debtValue = 0;
  for (const row of rows) {
    const value = row.marketValue ?? 0;
    const bucket = classifyTreasuryBucket(row);
    if (bucket === "cash") cashValue += value;
    else if (bucket === "btc") bitcoinValue += value;
    else if (bucket === "xbt") xbtValue += value;
    else if (bucket === "debt") debtValue += value;
  }
  // Securities residual of the investable book (total minus liabilities).
  const investableTotal = total - debtValue;
  const securitiesValue = Math.max(
    0,
    investableTotal - cashValue - bitcoinValue - xbtValue,
  );
  const pct = allocationBucketPercents({
    securities: securitiesValue,
    cash: cashValue,
    bitcoin: bitcoinValue,
    xbt: xbtValue,
  });
  return {
    total,
    cashValue,
    securitiesValue,
    bitcoinValue,
    xbtValue,
    debtValue,
    cashPct: pct.cashPct,
    securitiesPct: pct.securitiesPct,
    bitcoinPct: pct.bitcoinPct,
    xbtPct: pct.xbtPct,
  };
}

export function addTreasuryHoldingValue(
  totals: Pick<
    TreasuryBreakdown,
    "cashValue" | "btcValue" | "xbtValue" | "equitiesValue" | "debtValue"
  >,
  row: TreasuryHoldingRow,
): void {
  const value = row.marketValue ?? 0;
  const bucket = classifyTreasuryBucket(row);
  if (bucket === "cash") totals.cashValue += value;
  else if (bucket === "btc") totals.btcValue += value;
  else if (bucket === "xbt") totals.xbtValue += value;
  else if (bucket === "debt") totals.debtValue += value;
  else totals.equitiesValue += value;
}

/** eToro-style CFD book ticker (`ETH.CFD`) — separate FIFO from the spot book. */
export function isCfdBookSymbol(symbol: string): boolean {
  const normalized = symbol.trim().toUpperCase();
  return normalized.endsWith(".CFD") || normalized.endsWith("-CFD");
}

/** Holdings display ticker — CFD lots show ETH / BTC + mark, not ETH.CFD. */
export function displayCfdBookSymbol(symbol: string): string {
  const trimmed = symbol.trim();
  const normalized = trimmed.toUpperCase();
  if (normalized.endsWith(".CFD") || normalized.endsWith("-CFD")) {
    return normalized.slice(0, -4);
  }
  return trimmed;
}

/** Book ticker for a CFD lot (`ETH` → `ETH.CFD`; already-suffixed stays). */
export function cfdBookTicker(symbol: string): string {
  const core = displayCfdBookSymbol(symbol).trim().toUpperCase();
  return core ? `${core}.CFD` : "";
}

/** Bitcoin CFD book ticker — same BTC view, separate lots from real BTC. */
export function isBtcCfdSymbol(symbol: string): boolean {
  if (!isCfdBookSymbol(symbol)) return false;
  const core = displayCfdBookSymbol(symbol);
  return core === "BTC" || core === "XBT" || core === "BITCOIN";
}

export function isBtcSymbol(symbol: string): boolean {
  const core = displayCfdBookSymbol(symbol).toUpperCase();
  return core === "BTC" || core === "BITCOIN" || core === "XBT";
}

/**
 * Ticker a captain reads. The book keeps BTC and BTCB2. The screen says BTC
 * for SHA-256 (BTC, XBT, BITCOIN) and XBT for BLAKE2b (BTCB2), so the two
 * coins never share a ticker. Display only: never store or match on it.
 */
export function captainCoinTicker(symbol: string): string {
  if (isXbtForkSymbol(symbol)) return "XBT";
  if (!isCfdBookSymbol(symbol) && isBtcSymbol(symbol)) return "BTC";
  return displayCfdBookSymbol(symbol);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Latest ISO date among cash holdings (opening balance / last cash activity).
 * Used for Bridge cash “as of” — independent of market price freshness.
 */
export function resolveTreasuryCashAsOfDate(
  rows: readonly Pick<TreasuryHoldingRow, "assetClass" | "lastPurchaseDate">[],
): string | null {
  let max: string | null = null;
  for (const row of rows) {
    if (row.assetClass !== "cash") continue;
    const d = row.lastPurchaseDate?.trim() ?? "";
    if (!ISO_DATE.test(d)) continue;
    if (max == null || d > max) max = d;
  }
  return max;
}

export function computeTreasuryBreakdown(
  rows: TreasuryHoldingRow[],
  totalAum?: number,
  options?: ComputeTreasuryBreakdownOptions,
): TreasuryBreakdown {
  const allocation = allocateAssetClasses(rows, totalAum);

  return {
    totalAum: allocation.total,
    cashValue: allocation.cashValue,
    btcValue: allocation.bitcoinValue,
    xbtValue: allocation.xbtValue,
    equitiesValue: allocation.securitiesValue,
    debtValue: allocation.debtValue,
    cashPct: allocation.cashPct,
    btcPct: allocation.bitcoinPct,
    xbtPct: allocation.xbtPct,
    equitiesPct: allocation.securitiesPct,
    cashCurrencies: withCashCurrencyFallback(
      collectCashCurrencies(rows),
      allocation.cashValue,
      options?.baseCurrency,
    ),
    cashAsOfDate: resolveTreasuryCashAsOfDate(rows),
  };
}
