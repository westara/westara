/**
 * Plausibility guard for writes into the SHARED price tables (`price_cache`,
 * `price_history`). Those rows have no user column: every household reads the
 * same `symbol:asset_class` row, so one bad write is everyone's bad price.
 * Pure (no DB / server-only imports) so cron, manual refresh, instrument save
 * and backfill all decide the same way.
 *
 * Thresholds (documented in eng-prepush NOTES.md):
 * - a value that is not a finite number, or is 0 or negative, is never written;
 * - a new mark more than {@link SHARED_PRICE_MAX_JUMP_RATIO}× above or below the
 *   last good shared value is rejected, unless the vendor confirms the move
 *   (its own 24 h change puts the implied previous price within
 *   {@link SHARED_PRICE_CONFIRM_TOLERANCE_RATIO}× of our last good value);
 * - "last good value" is only a row that is itself trusted: positive, not a
 *   legacy pre-real-FX Yahoo row, not an E2E stub, carrying the expected
 *   provenance tag (coins: `coingecko:<allowlist id>`), and fetched within
 *   {@link SHARED_PRICE_REFERENCE_MAX_AGE_MS}. An older or untrusted row is no
 *   reference, so a correct quote can replace a poisoned row, and a real move
 *   that is held back is accepted once the old reference has aged out;
 * - a row fetched before {@link SHARED_PRICE_TRUSTED_SINCE_MS} (the S0 fix
 *   deploy) is never a reference, and a row with no timestamp is never one.
 */

import {
  isLegacyYahooCacheSource,
  isPriceCacheE2eStub,
} from "@/lib/captain/pricing/price-cache-source-shared";
import { PRICE_MARK_ATTENTION_MS } from "@/lib/captain/pricing/price-ttl-shared";

/** Max ratio between a new shared mark and the last good shared mark (3×). */
export const SHARED_PRICE_MAX_JUMP_RATIO = 3;

/**
 * Vendor confirmation: implied previous price (next ÷ (1 + change%/100)) must
 * be within 1.5× of our last good value for an out-of-band move to pass.
 */
export const SHARED_PRICE_CONFIRM_TOLERANCE_RATIO = 1.5;

/** A last good value older than 72 h is no longer a jump reference. */
export const SHARED_PRICE_REFERENCE_MAX_AGE_MS = 72 * 60 * 60 * 1000;

/**
 * S0 trust cutoff. The fix (main 2f2303c5) was READY on Vercel at
 * 2026-10-02 20:59:09 Berlin = 18:59:09Z; the cutoff adds a ~6 min margin
 * (19:05:00Z) so a request still finishing on the old deployment cannot
 * write a trusted row. Before it, a household's own CoinGecko id or listing
 * ticker could decide what was written into a shared row, so no row fetched
 * before this instant is trusted: it is never a jump reference (a correct
 * quote always replaces it), apply does not serve it as a live mark, it never
 * feeds shared history, and its change_pct is not shown. Rows are refetched
 * every cron, so the margin costs nothing.
 */
export const SHARED_PRICE_TRUSTED_SINCE_MS = Date.parse("2026-10-02T19:05:00Z");

export function isValidSharedPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * True when a shared row was written after the S0 fix deploy. A missing or
 * unparseable timestamp counts as "before" (untrusted).
 */
export function isSharedRowFetchedAfterFix(fetchedAt: unknown): boolean {
  const ms = toMs(fetchedAt);
  return ms != null && ms >= SHARED_PRICE_TRUSTED_SINCE_MS;
}

/** Number or numeric string only (DB numerics arrive as strings). */
function toNumber(value: unknown): number | null {
  let n: number;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && value.trim() !== "") {
    n = Number(value);
  } else return null;
  return Number.isFinite(n) ? n : null;
}

function toMs(value: unknown): number | null {
  if (value == null) return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

export type SharedPriceReferenceRow = {
  price: unknown;
  source: string | null | undefined;
  fetchedAt?: Date | string | null;
};

/**
 * Last good shared price, or null when the row may not act as a reference.
 * `expectedSource` (exact match) is set for coin rows: only a row tagged with
 * the allowlist id is "good"; an untagged or other-id row is untrusted.
 */
export function trustedSharedReferencePrice(
  row: SharedPriceReferenceRow | null | undefined,
  options?: { expectedSource?: string | null; nowMs?: number },
): number | null {
  if (!row) return null;
  const source = (row.source ?? "").trim();
  if (isLegacyYahooCacheSource(source) || isPriceCacheE2eStub(source)) {
    return null;
  }
  if (options?.expectedSource && source !== options.expectedSource) {
    return null;
  }
  const price = toNumber(row.price);
  if (!isValidSharedPrice(price)) return null;
  // No timestamp → no reference (it would never expire).
  const fetchedMs = toMs(row.fetchedAt);
  if (fetchedMs == null) return null;
  // Written before the S0 fix: possibly poisoned, never a reference.
  if (fetchedMs < SHARED_PRICE_TRUSTED_SINCE_MS) return null;
  const nowMs = options?.nowMs ?? Date.now();
  if (nowMs - fetchedMs > SHARED_PRICE_REFERENCE_MAX_AGE_MS) return null;
  return price;
}

function withinRatio(next: number, ref: number, maxRatio: number): boolean {
  const ratio = next / ref;
  return ratio <= maxRatio && ratio >= 1 / maxRatio;
}

/** True when the vendor's own 24 h change explains the jump. */
export function isJumpConfirmedBySource(input: {
  nextPrice: number;
  previousPrice: number;
  changePct: number | null | undefined;
}): boolean {
  const pct = toNumber(input.changePct);
  if (pct == null || pct <= -100) return false;
  const implied = input.nextPrice / (1 + pct / 100);
  if (!isValidSharedPrice(implied)) return false;
  return withinRatio(
    implied,
    input.previousPrice,
    SHARED_PRICE_CONFIRM_TOLERANCE_RATIO,
  );
}

export type SharedPriceWriteDecision =
  | { action: "write"; previousPrice: number | null; confirmed: boolean }
  | {
      action: "reject";
      reason: "invalid" | "implausible_jump";
      previousPrice: number | null;
    };

/** Decide one shared-row write. Callers keep the old row on `reject`. */
export function decideSharedPriceWrite(input: {
  nextPrice: unknown;
  /** Vendor 24 h change % for the new mark, when the vendor sends one. */
  changePct?: number | null;
  existing?: SharedPriceReferenceRow | null;
  expectedSource?: string | null;
  nowMs?: number;
}): SharedPriceWriteDecision {
  const next = toNumber(input.nextPrice);
  if (!isValidSharedPrice(next)) {
    return { action: "reject", reason: "invalid", previousPrice: null };
  }
  const previousPrice = trustedSharedReferencePrice(input.existing, {
    expectedSource: input.expectedSource,
    nowMs: input.nowMs,
  });
  if (previousPrice == null) {
    return { action: "write", previousPrice: null, confirmed: false };
  }
  if (withinRatio(next, previousPrice, SHARED_PRICE_MAX_JUMP_RATIO)) {
    return { action: "write", previousPrice, confirmed: false };
  }
  if (
    isJumpConfirmedBySource({
      nextPrice: next,
      previousPrice,
      changePct: input.changePct,
    })
  ) {
    return { action: "write", previousPrice, confirmed: true };
  }
  return { action: "reject", reason: "implausible_jump", previousPrice };
}

/**
 * Day change % of a shared price_cache row for display, or null ("no data")
 * when the row predates the S0 trust cutoff, has no timestamp, or is older
 * than 30 min (F-NEW-2). Only numbers / numeric strings count.
 */
export function sharedDayChangePct(
  row: { changePct: unknown; fetchedAt: unknown },
  nowMs: number = Date.now(),
): number | null {
  const fetchedMs = toMs(row.fetchedAt);
  if (fetchedMs == null || fetchedMs < SHARED_PRICE_TRUSTED_SINCE_MS) {
    return null;
  }
  if (nowMs - fetchedMs >= PRICE_MARK_ATTENTION_MS) return null;
  return toNumber(row.changePct);
}
