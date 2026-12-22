import "server-only";

import { isUsablePublicDisplayPrice } from "@captain/billing-shared/gtm-shared";
import type {
  BillingCampaignRow,
  BillingOfferRow,
} from "@/lib/billing/gtm-shared";

/** Short TTL for hot-path GTM reads (layout labels, Bridge surfaces, webhooks). */
export const GTM_CATALOG_CACHE_TTL_MS = 45_000;

type CatalogSnapshot = {
  offers: BillingOfferRow[];
  campaigns: BillingCampaignRow[];
};

type LabelCacheEntry = {
  at: number;
  labels: { pro: string | null; family: string | null };
};

let catalogCache: { at: number; data: CatalogSnapshot } | null = null;
const labelCacheByLocale = new Map<"en" | "de", LabelCacheEntry>();

export function getCachedGtmCatalog(): CatalogSnapshot | null {
  if (!catalogCache) return null;
  if (Date.now() - catalogCache.at > GTM_CATALOG_CACHE_TTL_MS) {
    catalogCache = null;
    return null;
  }
  return catalogCache.data;
}

export function setCachedGtmCatalog(data: CatalogSnapshot): void {
  catalogCache = { at: Date.now(), data };
}

export function getCachedPublicPriceLabels(
  locale: "en" | "de",
): { pro: string | null; family: string | null } | null {
  const entry = labelCacheByLocale.get(locale);
  if (!entry) return null;
  if (Date.now() - entry.at > GTM_CATALOG_CACHE_TTL_MS) {
    labelCacheByLocale.delete(locale);
    return null;
  }
  // Bust process cache if a fixture/E2E label snuck in before the guard
  const { pro, family } = entry.labels;
  if (
    (pro != null && !isUsablePublicDisplayPrice(pro)) ||
    (family != null && !isUsablePublicDisplayPrice(family))
  ) {
    labelCacheByLocale.delete(locale);
    return null;
  }
  return entry.labels;
}

export function setCachedPublicPriceLabels(
  locale: "en" | "de",
  labels: { pro: string | null; family: string | null },
): void {
  // Never cache fixture/E2E strings — resolve path falls back to catalog seed.
  labelCacheByLocale.set(locale, {
    at: Date.now(),
    labels: {
      pro:
        labels.pro == null || isUsablePublicDisplayPrice(labels.pro)
          ? labels.pro
          : null,
      family:
        labels.family == null || isUsablePublicDisplayPrice(labels.family)
          ? labels.family
          : null,
    },
  });
}

/** Call after Ops mutates offers/campaigns so hot paths re-read. */
export function invalidateGtmCatalogCache(): void {
  catalogCache = null;
  labelCacheByLocale.clear();
}

/** Test helper — reset process-local caches. */
export function resetGtmCatalogCacheForTests(): void {
  invalidateGtmCatalogCache();
}
