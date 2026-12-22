/**
 * Klassen allocation book: true asset classes
 * (ETF · Aktien · Edelmetalle · Bargeld · Bitcoin · Sonstiges).
 * Edelmetalle is a read-time class for quoted certificates, not an asset_class.
 * Listing regions (US / EU) stay out of this book — optional Regionen view.
 */

import {
  PRECIOUS_METAL_ALLOCATION_KEY,
  preciousMetalClassFromInstrument,
} from "@/lib/captain/bridge/precious-metal-class-shared";
import { normalizeAssetClass } from "@/lib/captain/core/asset-class-shared";
import { simplifySecurityNameForSearch } from "@/lib/captain/pricing/instrument-search-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

export const BRIDGE_ALLOCATION_CLASS_KEYS = [
  "etf",
  "equity",
  "precious_metals",
  "cash",
  "bitcoin",
  "xbt",
  "other",
] as const;

export type BridgeAllocationClassKey =
  (typeof BRIDGE_ALLOCATION_CLASS_KEYS)[number];

export const BRIDGE_ALLOCATION_REGION_KEYS = [
  "us_equity",
  "eu_equity",
] as const;

export type BridgeAllocationRegionKey =
  (typeof BRIDGE_ALLOCATION_REGION_KEYS)[number];

/** Min weight for a named slice — below this folds into Sonstige / other. */
export const BRIDGE_ALLOCATION_MIN_SLICE_PCT = 3;

/** Map a Fleet asset-class slug to a Klassen bucket. */
export function allocationClassKeyFromAssetClass(
  assetClass: string,
): BridgeAllocationClassKey {
  const normalized = normalizeAssetClass(assetClass);
  if (normalized === "etf") return "etf";
  if (normalized === "bitcoin") return "bitcoin";
  if (normalized === "cash") return "cash";
  if (normalized === "us_equity" || normalized === "eu_equity") {
    return "equity";
  }
  return "other";
}

/**
 * Klassen key for one holding. A quoted certificate can be Edelmetalle.
 * Callers without an instrument keep {@link allocationClassKeyFromAssetClass}.
 */
export function allocationClassKeyForHolding(input: {
  assetClass: string;
  isin?: string | null;
  name?: string | null;
  symbol?: string | null;
  /** Report-priced fund. Klassen uses Fonds, not the listing class. */
  quoteMode?: string | null;
}): BridgeAllocationClassKey | "fund" {
  if (input.quoteMode === "statement") return "fund";
  if (isXbtForkSymbol(input.symbol ?? "")) return "xbt";
  const metal = preciousMetalClassFromInstrument({
    isin: input.isin,
    name: input.name,
    assetClass: input.assetClass,
    symbol: input.symbol,
  });
  if (metal) return PRECIOUS_METAL_ALLOCATION_KEY;
  return allocationClassKeyFromAssetClass(input.assetClass);
}

/** Listing-market region for an optional Regionen view — never mixed into Klassen. */
export function allocationRegionKeyFromAssetClass(
  assetClass: string,
): BridgeAllocationRegionKey | null {
  const normalized = normalizeAssetClass(assetClass);
  if (normalized === "us_equity" || normalized === "eu_equity") {
    return normalized;
  }
  return null;
}

/**
 * Short clean legend name from a bank/legal instrument string.
 * "TESLA INC. REGISTERED SHARES…" → "Tesla"; empty → null.
 * Short ALL-CAPS tokens (SAP, SE) stay as acronyms.
 */
export function formatHoldingShortDisplayName(
  name: string | null | undefined,
): string | null {
  const raw = name?.trim();
  if (!raw) return null;
  const simplified = simplifySecurityNameForSearch(raw)
    // Drop UI truncation tails ("D…") and bare ellipsis tokens.
    .replace(/(^|\s)[A-Za-z]\u2026?(?=\s|$)/g, " ")
    .replace(/\u2026/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!simplified) return null;
  return simplified
    .split(/\s+/)
    .map((token) => {
      if (!token || !/[A-Z]/.test(token) || token !== token.toUpperCase()) {
        return token;
      }
      // Keep short ticker-like acronyms (SAP, SE, BMW).
      if (token.length <= 3) return token;
      return token.charAt(0) + token.slice(1).toLowerCase();
    })
    .join(" ");
}

export type FoldableAllocationSlice = {
  key: string;
  value: number;
  pct: number;
  otherCount?: number;
};

/**
 * Fold every non-other slice under `minPct` into `other`.
 * Surviving named slices keep order; other is always last when present.
 */
export function foldAllocationSlicesBelowPct<T extends FoldableAllocationSlice>(
  slices: readonly T[],
  totalAum: number,
  options: {
    minPct?: number;
    createOther: (folded: {
      value: number;
      pct: number;
      otherCount: number;
    }) => T;
    mergeOther: (
      existing: T,
      folded: { value: number; pct: number; otherCount: number },
    ) => T;
  },
): T[] {
  const minPct = options.minPct ?? BRIDGE_ALLOCATION_MIN_SLICE_PCT;
  if (!(totalAum > 0) || slices.length === 0) return [...slices];

  const kept: T[] = [];
  let other: T | null = null;
  let foldedValue = 0;
  let foldedCount = 0;

  for (const slice of slices) {
    if (slice.key === "other") {
      other = slice;
      continue;
    }
    if (slice.pct < minPct) {
      foldedValue += slice.value;
      foldedCount += 1;
      continue;
    }
    kept.push(slice);
  }

  if (foldedValue <= 0 && !other) return kept;

  const otherValue = (other?.value ?? 0) + foldedValue;
  const otherCount = (other?.otherCount ?? 0) + foldedCount;
  const otherPct = (otherValue / totalAum) * 100;
  const folded = {
    value: otherValue,
    pct: otherPct,
    otherCount,
  };

  if (other) {
    return [...kept, options.mergeOther(other, folded)];
  }
  if (foldedValue <= 0) return kept;
  return [...kept, options.createOther(folded)];
}

/**
 * S4 done-when 8 (flag on): a negative cash total never draws a slice.
 * Only the cash slice is dropped; other slices stay as they are.
 */
export function withoutNonPositiveCashSlice<
  T extends { key: string; value: number },
>(slices: readonly T[]): T[] {
  return slices.filter(
    (slice) =>
      !(
        (slice.key === "cash" || slice.key.startsWith("cash:")) &&
        slice.value <= 0
      ),
  );
}
