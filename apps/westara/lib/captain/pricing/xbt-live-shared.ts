/**
 * XBT (Bitcoin BLAKE2b) book identity and the xbt.live daily reference.
 * The live print is not a mark. Client-safe: no fetch, no server-only.
 */

import { isPriceMarkWithinAttention } from "@/lib/captain/pricing/price-ttl-shared";

export const XBT_FORK_BOOK_SYMBOL = "BTCB2";
export const XBT_LIVE_SOURCE = "xbt.live";
/**
 * A shared BTCB2 mark above this is a Bitcoin price on the fork symbol.
 * On-add must not reuse it; the reference fetch replaces it.
 */
export const XBT_MARK_MAX_EUR = 5_000;
/** Previous ÷ next at or above this is a Bitcoin price, not an XBT* move. */
export const XBT_MISLABEL_MIN_RATIO = 20;

export function xbtPriceIsMislabeledBitcoin(
  previous: number,
  next: number,
): boolean {
  return (
    Number.isFinite(previous) &&
    Number.isFinite(next) &&
    next > 0 &&
    previous / next >= XBT_MISLABEL_MIN_RATIO
  );
}
export const XBT_LIVE_METHOD = "xbt.live-ref-v1";
/** First UTC day with a reference rate. */
export const XBT_REFERENCE_HISTORY_START = "2026-09-01";
/** Fair-use floor. One shared fetch, never faster than this. */
export const XBT_LIVE_MIN_POLL_MS = 60_000;
export const XBT_LIVE_LATEST_URL = "https://xbt.live/api/v1/reference/latest";
export const XBT_LIVE_DAILY_URL = "https://xbt.live/api/v1/reference/daily";
export const XBT_LIVE_CREDIT_URL = "https://xbt.live/data/";

/** Captain-facing ticker. Stored book symbol stays `BTCB2`. */
export const XBT_STAR_DISPLAY = "XBT*";
/** Price-listing footnote. All 11 locales live in `instrumentSetup.xbtFootnote`. */
export const XBT_MANUAL_FOOTNOTE_KEY = "instrumentSetup.xbtFootnote";

const FORK_ALIASES = new Set(["BTCB2", "BIP110", "XBT*"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isXbtForkSymbol(symbol: string): boolean {
  return FORK_ALIASES.has(symbol.trim().toUpperCase());
}

/** True when a booking must attach the shared xbt.live mark. Bare BTC is false. */
export function bookingNeedsXbtLiveMark(symbols: readonly string[]): boolean {
  return symbols.some((symbol) => isXbtForkSymbol(symbol));
}

/**
 * True when a fleet read should ask xbt.live again for this holding.
 * Missing or non-positive marks, and marks older than the attention window.
 * Bare BTC is false.
 */
export function xbtHoldingMarkNeedsRefresh(input: {
  symbol: string;
  lastPrice: number | null;
  priceUpdatedAt?: Date | string | null;
  now?: number;
}): boolean {
  if (!isXbtForkSymbol(input.symbol)) return false;
  if (input.lastPrice == null || !(input.lastPrice > 0)) return true;
  return !isPriceMarkWithinAttention(input.priceUpdatedAt, input.now);
}

/** Book symbol for a fork alias. `XBT*`, `BIP110`, and `BTCB2` store as `BTCB2`. */
export function xbtForkBookSymbol(symbol: string): string | null {
  return isXbtForkSymbol(symbol) ? XBT_FORK_BOOK_SYMBOL : null;
}

export type ManualAddPriceResolution = {
  /** Captain ticker. `XBT*` stays `XBT*` here; the book row is `bookSymbol`. */
  symbol: string;
  bookSymbol: string;
  source: typeof XBT_LIVE_SOURCE | "coingecko";
  footnoteKey: typeof XBT_MANUAL_FOOTNOTE_KEY | null;
};

/**
 * Manual add. `XBT*` is the BLAKE2b coin and the xbt.live daily reference.
 * Bare `XBT` stays Bitcoin. Never CoinGecko bitcoin.
 */
export function resolveManualAddPrice(
  symbol: string,
): ManualAddPriceResolution | null {
  const normalized = symbol.trim().toUpperCase();
  if (isXbtForkSymbol(normalized)) {
    return {
      symbol:
        normalized === XBT_STAR_DISPLAY
          ? XBT_STAR_DISPLAY
          : XBT_FORK_BOOK_SYMBOL,
      bookSymbol: XBT_FORK_BOOK_SYMBOL,
      source: XBT_LIVE_SOURCE,
      footnoteKey: XBT_MANUAL_FOOTNOTE_KEY,
    };
  }
  return null;
}

export type XbtDailyReference = {
  /** Finalized UTC day. */
  date: string;
  /** Reference rate in USD (`last_final.price_usd`). */
  priceUsd: number;
  method: string;
};

function num(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/**
 * Live print in USD (`live.price_usd`). Not a mark.
 * Null when the print is missing or not a positive number.
 */
export function parseXbtLivePrintUsd(payload: unknown): number | null {
  const live = asRecord(asRecord(payload)?.live);
  if (!live) return null;
  const priceUsd = num(live.price_usd);
  if (priceUsd == null || !(priceUsd > 0)) return null;
  return priceUsd;
}

function acceptedReferenceMethod(value: unknown): boolean {
  return typeof value === "string" && value.trim() === XBT_LIVE_METHOD;
}

/**
 * One finalized reference day. Null unless `method` is exactly
 * `xbt.live-ref-v1`. A missing method is not filled in.
 */
function parseXbtReferenceDay(
  day: Record<string, unknown>,
): XbtDailyReference | null {
  const date = typeof day.date === "string" ? day.date.trim() : "";
  if (!ISO_DATE.test(date) || date < XBT_REFERENCE_HISTORY_START) return null;
  const priceUsd = num(day.price_usd);
  if (priceUsd == null || !(priceUsd > 0)) return null;
  if (!acceptedReferenceMethod(day.method)) return null;
  return { date, priceUsd, method: XBT_LIVE_METHOD };
}

/**
 * Last finalized daily reference. Ignores `live`.
 * Returns null when the day, the price, the method, or the start date is unusable.
 */
export function parseXbtDailyReference(
  payload: unknown,
): XbtDailyReference | null {
  const day = asRecord(asRecord(payload)?.last_final);
  if (!day) return null;
  return parseXbtReferenceDay(day);
}

/**
 * Immutable daily reference series (`/api/v1/reference/daily`).
 * The root method must be `xbt.live-ref-v1`. Days with another method,
 * a missing method, or a date before the series starts are dropped.
 */
export function parseXbtDailyReferenceSeries(
  payload: unknown,
): XbtDailyReference[] {
  const root = asRecord(payload);
  if (!root || !acceptedReferenceMethod(root.method)) return [];
  if (!Array.isArray(root.data)) return [];
  const out: XbtDailyReference[] = [];
  for (const item of root.data) {
    const day = asRecord(item);
    if (!day) continue;
    const parsed = parseXbtReferenceDay(day);
    if (parsed) out.push(parsed);
  }
  return out;
}

/** Inclusive UTC days from the series start through `endDate`. */
export function xbtReferenceSpanDays(endDate: string): number {
  if (!ISO_DATE.test(endDate) || endDate < XBT_REFERENCE_HISTORY_START) {
    return 0;
  }
  const startMs = Date.parse(`${XBT_REFERENCE_HISTORY_START}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(endMs)) return 0;
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
}

/**
 * True when the stored BTCB2 tape is shorter than the finalized span.
 * A full tape does not need another daily fetch.
 */
export function xbtReferenceHistoryNeedsBackfill(
  storedDays: number,
  throughDate: string,
): boolean {
  const span = xbtReferenceSpanDays(throughDate);
  if (span <= 0) return false;
  return !Number.isFinite(storedDays) || storedDays < span;
}
