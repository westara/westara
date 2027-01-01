/**
 * Client-safe fundamental snapshot for equities (Fleet position detail).
 * Values are display-oriented: ratios as unitless, growth/yield as percent points.
 */

import {
  detectMarket,
  toYfinanceSymbol,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import { numberFormatLocale } from "@/lib/i18n/config";

/**
 * Vendor / cache provenance.
 * - `roic` / `finnhub` — single vendor
 * - `merged` — ROIC preferred, Finnhub filled missing fields
 * - `none` — negative cache (lookup failed / no data)
 */
export type FundamentalsSource = "roic" | "finnhub" | "merged" | "none";

export type FundamentalsMetricId =
  | "peTtm"
  | "roic"
  | "revenueGrowthYoy"
  | "netDebtToEbitda"
  | "dividendYield";

export type EquityFundamentalsSnapshot = {
  /** Normalized lookup symbol (e.g. AAPL, SAP.DE). */
  symbol: string;
  /** Trailing P/E (unitless). */
  peTtm: number | null;
  /** Return on invested capital, percent points (e.g. 24.1 = 24.1%). */
  roic: number | null;
  /** YoY revenue growth, percent points. */
  revenueGrowthYoy: number | null;
  /** Net debt / EBITDA (unitless multiple). */
  netDebtToEbitda: number | null;
  /** Dividend yield, percent points. */
  dividendYield: number | null;
  /** Statement / metric as-of date (YYYY-MM-DD) when known. */
  asOf: string | null;
  source: FundamentalsSource;
  fetchedAt: string;
};

/** Positive hit TTL (shared global cache). */
export const FUNDAMENTALS_TTL_MS = 24 * 60 * 60 * 1000;
/** Empty / failed lookup TTL — avoid re-hitting free-tier rate limits. */
export const FUNDAMENTALS_NEGATIVE_TTL_MS = 60 * 60 * 1000;

const METRIC_KEYS = [
  "peTtm",
  "roic",
  "revenueGrowthYoy",
  "netDebtToEbitda",
  "dividendYield",
] as const satisfies readonly FundamentalsMetricId[];

/** Asset classes that may receive equity fundamentals. */
export function assetClassSupportsFundamentals(assetClass: string): boolean {
  return (
    assetClass === "us_equity" ||
    assetClass === "eu_equity" ||
    assetClass === "etf"
  );
}

export function hasAnyFundamentals(
  snapshot: EquityFundamentalsSnapshot | null | undefined,
): boolean {
  if (!snapshot) return false;
  return (
    snapshot.peTtm != null ||
    snapshot.roic != null ||
    snapshot.revenueGrowthYoy != null ||
    snapshot.netDebtToEbitda != null ||
    snapshot.dividendYield != null
  );
}

export function normalizeFundamentalsSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

/**
 * Stable global cache key — market-aware so EU and US never collide.
 * - EU: Yahoo-style (`SAP.DE`) whether input is `XETR:SAP`, `SAP.DE`, or bare + eu_equity
 * - US / other: bare ticker (`AAPL` from `NASDAQ:AAPL` or `AAPL`)
 */
export function fundamentalsCacheKey(
  symbol: string,
  pricingTicker?: string | null,
  assetClass?: string | null,
): string {
  const raw = (pricingTicker?.trim() || symbol).trim();
  if (!raw) return "";

  const market = detectMarket(raw, assetClass ?? undefined);
  if (market === "EU") {
    const yf = toYfinanceSymbol(raw);
    return yf
      ? normalizeFundamentalsSymbol(yf)
      : normalizeFundamentalsSymbol(raw);
  }

  const upper = normalizeFundamentalsSymbol(raw);
  const colon = upper.indexOf(":");
  if (colon > 0 && colon < upper.length - 1) {
    return upper.slice(colon + 1);
  }
  return upper;
}

function finiteOrNull(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return value;
}

export function buildFundamentalsSnapshot(input: {
  symbol: string;
  peTtm?: number | null;
  roic?: number | null;
  revenueGrowthYoy?: number | null;
  netDebtToEbitda?: number | null;
  dividendYield?: number | null;
  asOf?: string | Date | null;
  source: FundamentalsSource;
  fetchedAt?: string | Date;
}): EquityFundamentalsSnapshot {
  const fetchedAt =
    input.fetchedAt instanceof Date
      ? input.fetchedAt.toISOString()
      : (input.fetchedAt ?? new Date().toISOString());

  return {
    symbol: normalizeFundamentalsSymbol(input.symbol),
    peTtm: finiteOrNull(input.peTtm ?? null),
    roic: finiteOrNull(input.roic ?? null),
    revenueGrowthYoy: finiteOrNull(input.revenueGrowthYoy ?? null),
    netDebtToEbitda: finiteOrNull(input.netDebtToEbitda ?? null),
    dividendYield: finiteOrNull(input.dividendYield ?? null),
    asOf: normalizeAsOf(input.asOf),
    source: input.source,
    fetchedAt,
  };
}

function normalizeAsOf(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  return s || null;
}

export const FUNDAMENTALS_METRIC_ORDER: FundamentalsMetricId[] = [
  "peTtm",
  "roic",
  "revenueGrowthYoy",
  "netDebtToEbitda",
  "dividendYield",
];

export function parseFundamentalsSource(
  value: string | null | undefined,
): FundamentalsSource {
  if (
    value === "roic" ||
    value === "finnhub" ||
    value === "merged" ||
    value === "none"
  ) {
    return value;
  }
  // Legacy rows (e.g. old "cache") — keep metrics usable, mark provenance unknown as none.
  if (value === "cache") return "merged";
  return "none";
}

/** Metrics still null on a snapshot (candidates for a secondary vendor fill). */
export function missingFundamentalsMetrics(
  snapshot: EquityFundamentalsSnapshot | null | undefined,
): FundamentalsMetricId[] {
  if (!snapshot) return [...FUNDAMENTALS_METRIC_ORDER];
  return FUNDAMENTALS_METRIC_ORDER.filter((id) => {
    const v = snapshot[id];
    return v == null || !Number.isFinite(v);
  });
}

/**
 * Prefer `primary` non-null fields; fill gaps from `secondary`.
 * Source becomes `merged` when both sides contribute at least one metric.
 */
export function mergeFundamentalsSnapshots(
  primary: EquityFundamentalsSnapshot | null,
  secondary: EquityFundamentalsSnapshot | null,
  options?: { symbol?: string },
): EquityFundamentalsSnapshot | null {
  if (!primary && !secondary) return null;
  if (primary && !secondary) return primary;
  if (!primary && secondary) return secondary;

  const a = primary as EquityFundamentalsSnapshot;
  const b = secondary as EquityFundamentalsSnapshot;
  const symbol = normalizeFundamentalsSymbol(
    options?.symbol ?? (a.symbol || b.symbol),
  );

  let primaryContributed = false;
  let secondaryContributed = false;
  const metrics: Record<FundamentalsMetricId, number | null> = {
    peTtm: null,
    roic: null,
    revenueGrowthYoy: null,
    netDebtToEbitda: null,
    dividendYield: null,
  };

  for (const id of METRIC_KEYS) {
    const fromA = finiteOrNull(a[id]);
    const fromB = finiteOrNull(b[id]);
    if (fromA != null) {
      metrics[id] = fromA;
      primaryContributed = true;
    } else if (fromB != null) {
      metrics[id] = fromB;
      secondaryContributed = true;
    }
  }

  let source: FundamentalsSource;
  if (primaryContributed && secondaryContributed) {
    source = "merged";
  } else if (primaryContributed) {
    source = a.source === "none" ? "roic" : a.source;
  } else {
    source = b.source === "none" ? "finnhub" : b.source;
  }

  const asOf = a.asOf ?? b.asOf;
  const aTs = Date.parse(a.fetchedAt);
  const bTs = Date.parse(b.fetchedAt);
  const fetchedAt =
    Number.isFinite(aTs) && Number.isFinite(bTs) && aTs >= bTs
      ? a.fetchedAt
      : Number.isFinite(bTs)
        ? b.fetchedAt
        : a.fetchedAt;

  const merged = buildFundamentalsSnapshot({
    symbol,
    ...metrics,
    asOf,
    source,
    fetchedAt,
  });

  return hasAnyFundamentals(merged) ? merged : null;
}

/** Empty row for negative cache (no metrics). */
export function emptyFundamentalsSnapshot(
  symbol: string,
  fetchedAt?: string | Date,
): EquityFundamentalsSnapshot {
  return buildFundamentalsSnapshot({
    symbol,
    source: "none",
    fetchedAt,
  });
}

export function fundamentalsCacheTtlMs(source: FundamentalsSource): number {
  return source === "none" ? FUNDAMENTALS_NEGATIVE_TTL_MS : FUNDAMENTALS_TTL_MS;
}

export type FundamentalsDisplayChip = {
  id: FundamentalsMetricId;
  value: string;
};

/** Format a single metric for calm UI chips. */
export function formatFundamentalsMetric(
  id: FundamentalsMetricId,
  value: number,
  locale = "en",
): string {
  const nf = new Intl.NumberFormat(numberFormatLocale(locale), {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  });

  switch (id) {
    case "peTtm":
      return nf.format(value);
    case "roic":
    case "revenueGrowthYoy":
    case "dividendYield": {
      const sign =
        id === "revenueGrowthYoy" && value > 0
          ? "+"
          : id === "revenueGrowthYoy" && value < 0
            ? "−"
            : "";
      const abs = id === "revenueGrowthYoy" ? Math.abs(value) : value;
      return `${sign}${nf.format(abs)}\u00a0%`;
    }
    case "netDebtToEbitda":
      return `${nf.format(value)}×`;
    default:
      return nf.format(value);
  }
}

export function listFundamentalsDisplayChips(
  snapshot: EquityFundamentalsSnapshot,
  locale = "en",
): FundamentalsDisplayChip[] {
  const chips: FundamentalsDisplayChip[] = [];
  for (const id of FUNDAMENTALS_METRIC_ORDER) {
    const raw = snapshot[id];
    if (raw == null || !Number.isFinite(raw)) continue;
    chips.push({ id, value: formatFundamentalsMetric(id, raw, locale) });
  }
  return chips;
}

export function isFundamentalsCacheFresh(
  fetchedAt: string | Date | null | undefined,
  nowMs = Date.now(),
  ttlMs = FUNDAMENTALS_TTL_MS,
): boolean {
  if (!fetchedAt) return false;
  const ts =
    fetchedAt instanceof Date ? fetchedAt.getTime() : Date.parse(fetchedAt);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts < ttlMs;
}

/** Map common fleet tickers to ROIC exchange:symbol candidates. */
export function roicIdentifierCandidates(symbol: string): string[] {
  const raw = symbol.trim().toUpperCase();
  if (!raw) return [];

  if (raw.includes(":")) return [raw];

  // Yahoo-style EU: SAP.DE → XETR:SAP
  if (raw.includes(".")) {
    const [local, suffix] = raw.split(".");
    if (!local) return [raw];
    const map: Record<string, string> = {
      DE: "XETR",
      PA: "PAR",
      AS: "AMS",
      MI: "MIL",
      L: "LSE",
      SW: "SWX",
    };
    const ex = suffix ? map[suffix] : null;
    return ex ? [`${ex}:${local}`, raw] : [raw];
  }

  return [`NASDAQ:${raw}`, `NYSE:${raw}`, `AMEX:${raw}`, raw];
}
