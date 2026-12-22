/**
 * Holding mark: published ISIN, pricing ticker, crypto symbol, Bitcoin disc, or initials.
 * The browser loads /api/logos/isin, /api/logos/ticker, or /api/logos/crypto.
 * Bitcoin and XBT* are drawn locally and are not a Logo.dev lookup.
 * There is no company list and no issuer list.
 */

import {
  displayCfdBookSymbol,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/cash-symbol-shared";
import { publishedIsinForInstrument } from "@/lib/captain/pricing/instrument-identifiers";
import { parsePublishedIsin } from "@/lib/captain/pricing/isin-check-digit-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

/** Fixed well. 32px box, 8px radius — the product logo tile. */
export const HOLDING_LOGO_BOX_PX = 32;
/** Logo.dev download size. The tile is 32px, so this is 2×. */
export const HOLDING_LOGO_DEV_SIZE = "64";
/** A stored file is reused for a week. */
export const HOLDING_LOGO_READY_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * A stored miss is remembered for an hour, then asked again.
 * Freshness is `fetchedAt` plus this window, so an older miss row expires
 * on its own. Crypto misses are not written at all.
 */
export const HOLDING_LOGO_MISSING_MS = 60 * 60 * 1000;
/** Browser-only. A shared cache must not pin a 404. */
export const HOLDING_LOGO_MISS_CACHE_CONTROL = "private, max-age=300";

export type HoldingLogoInput = {
  symbol: string;
  name?: string | null;
  isin?: string | null;
  /** Fleet rows store the ISIN here. */
  instrumentIsin?: string | null;
  wkn?: string | null;
  /** Fleet rows store the WKN here. */
  instrumentWkn?: string | null;
  /** Listing such as TL0.F. Used when the ISIN is missing or not published. */
  pricingTicker?: string | null;
  assetClass?: string | null;
};

export type HoldingLogo =
  | { kind: "isin"; isin: string }
  | { kind: "ticker"; ticker: string }
  | { kind: "crypto"; symbol: string }
  /** Orange Bitcoin B. One bar is SHA-256. Two bars are Blake2b. */
  | { kind: "bitcoin"; lines: 1 | 2 }
  | { kind: "initials"; letters: string }
  | { kind: "none" };

export type HoldingLogoQuery =
  | { kind: "isin"; value: string }
  | { kind: "ticker"; value: string }
  | { kind: "crypto"; value: string };

export type HoldingLogoLoad =
  | { status: "file"; bytes: Uint8Array; contentType: string; etag: string }
  | { status: "miss" }
  | { status: "skip" };

const CRYPTO_SYMBOL = /^[A-Z0-9]{2,15}$/;
/** Longest first, so ETHUSDT loses USDT and not USD. */
const CRYPTO_QUOTES = ["USDT", "USD", "EUR"] as const;
const TICKER_BODY = /^[A-Z0-9]{1,12}$/;
const TICKER_SUFFIX = /^[A-Z]{1,5}$/;

/** MIC venue on a stored listing → Logo.dev exchange suffix. US venues stay bare. */
const VENUE_SUFFIX: Record<string, string> = {
  XETR: "DE",
  XFRA: "F",
  XHAM: "HM",
  XMUN: "MU",
  XBER: "BE",
  XDUS: "DU",
  XSTU: "SG",
  XPAR: "PA",
  XAMS: "AS",
  XLON: "L",
  XSWX: "SW",
  XNAS: "",
  XNYS: "",
  ARCX: "",
};

const NAME_SKIP = new Set([
  "AG",
  "SE",
  "SA",
  "NV",
  "PLC",
  "LTD",
  "INC",
  "CORP",
  "ETF",
  "UCITS",
  "ACC",
  "DIST",
]);

export function holdingLogoCacheControl(status: "ready" | "missing"): string {
  if (status === "missing") return HOLDING_LOGO_MISS_CACHE_CONTROL;
  const seconds = Math.floor(HOLDING_LOGO_READY_MS / 1000);
  return `public, max-age=${seconds}, s-maxage=${seconds}, stale-while-revalidate=${seconds}`;
}

export function holdingLogoCacheFresh(
  status: "ready" | "missing",
  fetchedAtMs: number,
  now: number,
): boolean {
  const ttl =
    status === "ready" ? HOLDING_LOGO_READY_MS : HOLDING_LOGO_MISSING_MS;
  return now - fetchedAtMs >= 0 && now - fetchedAtMs < ttl;
}

export function holdingLogoIsRemote(mark: HoldingLogo): boolean {
  return (
    mark.kind === "isin" || mark.kind === "ticker" || mark.kind === "crypto"
  );
}

function isCryptoClass(assetClass: string | null | undefined): boolean {
  const value = assetClass?.trim().toLowerCase() ?? "";
  return value === "bitcoin" || value === "crypto";
}

function isCashHolding(input: HoldingLogoInput): boolean {
  const asset = input.assetClass?.trim().toLowerCase() ?? "";
  if (asset === "cash") return true;
  return isLogbookCashSymbol(input.symbol);
}

/**
 * Fork book (BTCB2, BIP110) and any XBT listing that is not the SHA-256 alias.
 * Bare XBT and XBT.CFD stay on the Bitcoin crypto lookup when the class is a coin.
 */
export function isXbtHoldingLogo(symbol: string): boolean {
  if (isXbtForkSymbol(symbol)) return true;
  const core = displayCfdBookSymbol(symbol).toUpperCase();
  if (!core.startsWith("XBT")) return false;
  return core !== "XBT";
}

/**
 * Drop a fiat quote glued onto a coin ticker.
 * `ETH-EUR`, `ETH/EUR`, and `ETHEUR` become `ETH`. `USDT` stays `USDT`.
 * A one-character stem is left alone, so `BUSD` is not `B`.
 */
function stripCryptoQuoteSuffix(symbol: string): string {
  const separated = symbol.match(/^([A-Z0-9]{2,12})[-/](USDT|USD|EUR)$/);
  if (separated?.[1]) return separated[1];
  for (const quote of CRYPTO_QUOTES) {
    if (!symbol.endsWith(quote) || symbol.length <= quote.length + 1) continue;
    const stem = symbol.slice(0, -quote.length);
    if (CRYPTO_SYMBOL.test(stem)) return stem;
  }
  return symbol;
}

/**
 * Logo.dev crypto symbol. Bare XBT is Bitcoin. A fork is not a coin lookup.
 * Quote suffixes (EUR, USD, USDT) come off after the fork check, so `XBTUSD`
 * stays on the local XBT mark and `ETH-EUR` becomes `ETH`.
 */
export function parseHoldingLogoCrypto(value: string): string | null {
  const raw = value.trim();
  if (!raw || isXbtHoldingLogo(raw)) return null;
  if (isBtcSymbol(raw)) return "BTC";
  const symbol = stripCryptoQuoteSuffix(
    displayCfdBookSymbol(raw).toUpperCase(),
  );
  if (!CRYPTO_SYMBOL.test(symbol)) return null;
  if (isBtcSymbol(symbol)) return "BTC";
  return symbol;
}

export function parseHoldingLogoIsin(value: string): string | null {
  return parsePublishedIsin(value);
}

/**
 * Logo.dev ticker from a stored Price listing.
 * `TL0.F` stays. `XETR:DN3` becomes `DN3.DE`. A dot in the browser path
 * is written as `~` so the route is not treated as a file extension.
 */
export function normalizeHoldingLogoTicker(
  value: string | null | undefined,
): string | null {
  const raw = value?.trim().toUpperCase().replaceAll("~", ".") ?? "";
  if (!raw || raw.length > 24 || /\s/.test(raw)) return null;
  let symbol = raw;
  let suffix = "";
  const colon = raw.indexOf(":");
  if (colon > 0) {
    const venue = raw.slice(0, colon);
    if (!Object.hasOwn(VENUE_SUFFIX, venue)) return null;
    symbol = raw.slice(colon + 1);
    suffix = VENUE_SUFFIX[venue] ?? "";
  } else {
    const dot = raw.lastIndexOf(".");
    if (dot > 0) {
      symbol = raw.slice(0, dot);
      suffix = raw.slice(dot + 1);
    }
  }
  if (!TICKER_BODY.test(symbol)) return null;
  if (suffix && !TICKER_SUFFIX.test(suffix)) return null;
  if (parsePublishedIsin(symbol)) return null;
  return suffix ? `${symbol}.${suffix}` : symbol;
}

export function parseHoldingLogoTicker(value: string): string | null {
  return normalizeHoldingLogoTicker(value);
}

/** Canonical ISIN, listing ticker, or crypto symbol. Null when it cannot be looked up. */
export function normalizeHoldingLogoQuery(
  query: HoldingLogoQuery,
): HoldingLogoQuery | null {
  if (query.kind === "isin") {
    const isin = parseHoldingLogoIsin(query.value);
    return isin ? { kind: "isin", value: isin } : null;
  }
  if (query.kind === "ticker") {
    const ticker = parseHoldingLogoTicker(query.value);
    return ticker ? { kind: "ticker", value: ticker } : null;
  }
  const symbol = parseHoldingLogoCrypto(query.value);
  return symbol ? { kind: "crypto", value: symbol } : null;
}

export function holdingLogoCacheKey(query: HoldingLogoQuery): string | null {
  const normalized = normalizeHoldingLogoQuery(query);
  return normalized ? `${normalized.kind}:${normalized.value}` : null;
}

export function holdingLogoLetters(input: HoldingLogoInput): string {
  const name = input.name?.trim() ?? "";
  if (name) {
    const words = name
      .split(/[^A-Za-z0-9ÄÖÜäöü]+/)
      .filter((word) => word.length > 0 && !NAME_SKIP.has(word.toUpperCase()));
    const first = words[0];
    const second = words[1];
    if (first && second) {
      return `${first[0] ?? ""}${second[0] ?? ""}`.toUpperCase();
    }
    if (first && first.length >= 2) return first.slice(0, 2).toUpperCase();
  }
  const symbol = displayCfdBookSymbol(input.symbol).replace(
    /[^A-Za-z0-9]/g,
    "",
  );
  return symbol.slice(0, 2).toUpperCase() || "—";
}

/**
 * Map one holding to a mark. A coin uses its symbol. A stock uses a published
 * ISIN, then the stored Price listing. Cash has no mark. A company name is
 * not a lookup.
 */
export function resolveHoldingLogo(input: HoldingLogoInput): HoldingLogo {
  if (isCashHolding(input)) return { kind: "none" };
  if (isXbtHoldingLogo(input.symbol)) {
    return { kind: "bitcoin", lines: 2 };
  }

  if (isCryptoClass(input.assetClass)) {
    const symbol = parseHoldingLogoCrypto(input.symbol);
    if (symbol === "BTC") return { kind: "bitcoin", lines: 1 };
    if (symbol) return { kind: "crypto", symbol };
    return { kind: "initials", letters: holdingLogoLetters(input) };
  }

  const isin = publishedIsinForInstrument({
    isin: input.isin ?? input.instrumentIsin,
    wkn: input.wkn ?? input.instrumentWkn,
    symbol: input.symbol,
  });
  if (isin) return { kind: "isin", isin };
  const ticker = normalizeHoldingLogoTicker(input.pricingTicker);
  if (ticker) return { kind: "ticker", ticker };
  return { kind: "initials", letters: holdingLogoLetters(input) };
}

/** Same-origin mark. Null for initials and cash. */
export function holdingLogoSrc(mark: HoldingLogo): string | null {
  if (mark.kind === "isin") return `/api/logos/isin/${mark.isin}`;
  if (mark.kind === "ticker") {
    return `/api/logos/ticker/${mark.ticker.replaceAll(".", "~")}`;
  }
  if (mark.kind === "crypto") return `/api/logos/crypto/${mark.symbol}`;
  return null;
}
