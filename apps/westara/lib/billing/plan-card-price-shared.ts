/**
 * Catalog list price on billing cards — marketing copy is SSOT
 * (locale). Snapshot/GTM seed labels are English fallbacks only.
 */

const GENERIC_PRICE_LABELS = new Set([
  "Solo",
  "Family",
  "Free forever",
  "Free",
]);

export function resolveSaasPlanCardPriceLabel(
  marketingFallback: string | null | undefined,
  snapshotPriceLabel: string | null | undefined,
): string {
  const fallback = marketingFallback?.trim() ?? "";
  if (fallback) return fallback;
  const snapshot = snapshotPriceLabel?.trim() ?? "";
  if (!snapshot || GENERIC_PRICE_LABELS.has(snapshot)) return fallback;
  return snapshot;
}
