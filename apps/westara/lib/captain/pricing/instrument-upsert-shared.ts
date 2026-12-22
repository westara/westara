/**
 * Pure field-merge rules for user_instruments upsert.
 * Prevents partial updates from wiping unrelated columns.
 */

import {
  normalizeIsin,
  normalizePricingTicker,
  normalizeWkn,
  pricingTickersEquivalent,
} from "@/lib/captain/pricing/instrument-shared";

export type InstrumentUpsertExistingSnapshot = {
  pricingTicker: string;
  name: string | null;
  isin: string | null;
  wkn: string | null;
  coingeckoId: string | null;
};

export type InstrumentUpsertFieldPlan = {
  /** undefined = omit from SQL UPDATE (preserve). */
  name?: string | null;
  isin?: string | null;
  wkn?: string | null;
  coingeckoId?: string | null;
  /**
   * `now` → set verified timestamp
   * `null` → clear (listing changed without re-verify)
   * `omit` → leave existing timestamp
   */
  quoteVerifiedAt: "now" | null | "omit";
};

/**
 * Plan optional columns for instrument upsert.
 * - `undefined` input → omit (preserve on update; null on insert handled by caller)
 * - explicit null/empty → clear (null)
 * - listing change without markQuoteVerified → clear quoteVerifiedAt
 */
export function planUserInstrumentUpsertFields(input: {
  name?: string | null;
  isin?: string | null;
  wkn?: string | null;
  coingeckoId?: string | null;
  markQuoteVerified?: boolean;
  pricingTicker: string;
  existing?: InstrumentUpsertExistingSnapshot | null;
}): InstrumentUpsertFieldPlan {
  const name =
    input.name !== undefined ? input.name?.trim() || null : undefined;
  const coingeckoId =
    input.coingeckoId !== undefined
      ? input.coingeckoId?.trim() || null
      : undefined;
  const isin = input.isin !== undefined ? normalizeIsin(input.isin) : undefined;
  const wkn = input.wkn !== undefined ? normalizeWkn(input.wkn) : undefined;

  const nextListing = normalizePricingTicker(input.pricingTicker);
  // Use feed-key equivalence so XETR:SAP ↔ SAP.DE does not false-clear verify.
  const listingChanged =
    Boolean(input.existing) &&
    nextListing.length > 0 &&
    !pricingTickersEquivalent(
      input.existing?.pricingTicker ?? "",
      input.pricingTicker,
    );

  let quoteVerifiedAt: InstrumentUpsertFieldPlan["quoteVerifiedAt"] = "omit";
  if (input.markQuoteVerified) {
    quoteVerifiedAt = "now";
  } else if (listingChanged) {
    // Stale verification for a previous Price listing must not stay green.
    quoteVerifiedAt = null;
  } else if (!input.existing) {
    quoteVerifiedAt = null;
  }

  return {
    ...(name !== undefined ? { name } : {}),
    ...(isin !== undefined ? { isin } : {}),
    ...(wkn !== undefined ? { wkn } : {}),
    ...(coingeckoId !== undefined ? { coingeckoId } : {}),
    quoteVerifiedAt,
  };
}
