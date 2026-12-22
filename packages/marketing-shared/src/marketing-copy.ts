/**
 * Locale-resolved marketing copy for apps/marketing-web.
 */

import type { MarketingLocale } from "./locale-shared";
import { getMarketingLocaleBundle } from "./locales/catalog";
import { MARKETING_PATHS } from "./paths-shared";

/** Landing header nav ids — Product / Privacy / Pricing only. */
export const MARKETING_HEADER_NAV_IDS = [
  "product",
  "privacy",
  "plans",
] as const;

export type MarketingHeaderNavId = (typeof MARKETING_HEADER_NAV_IDS)[number];

export type MarketingHeaderNavItem = {
  id: MarketingHeaderNavId;
  href: string;
  label: string;
};

/** Thin header nav — three items. Footer is a separate list. */
export function getMarketingHeaderNavItems(
  locale: MarketingLocale,
): readonly MarketingHeaderNavItem[] {
  const nav = getMarketingNavLabels(locale);
  return [
    {
      id: "product",
      href: `${MARKETING_PATHS.home}#how-it-works`,
      label: nav.product,
    },
    {
      id: "privacy",
      href: `${MARKETING_PATHS.home}#privacy`,
      label: nav.privacy,
    },
    {
      id: "plans",
      href: MARKETING_PATHS.plans,
      label: nav.pricing,
    },
  ];
}

export function getMarketingBrand(locale: MarketingLocale) {
  const brand = getMarketingLocaleBundle(locale).brand;
  // Catalog already normalizes; assert required SEO entity fields for callers.
  return brand as typeof brand & {
    softwareName: string;
    seoTitle: string;
    metaDescription: string;
    alreadyHaveAccount: string;
    footerCopyright: string;
  };
}

export function getMarketingNavLabels(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).nav;
}

export function getMarketingLanding(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).landing;
}

export function getMarketingAccountSourceChips(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).accountSourceChips;
}

/** Full plans page (cards + comparison + FAQ) for locale. */
export function getMarketingPlansPage(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).plansPage;
}

export function getMarketingHelpUi(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).helpUi;
}

export function getMarketingGrokPrivacy(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).grokPrivacy;
}

export function getMarketingBridgePreviewCopy(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).bridgePreview;
}

export function getMarketingHouseholdPreviewCopy(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).householdPreview;
}

export function getMarketingCookieConsentCopy(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).cookieConsent;
}

export function getMarketingImprintChrome(locale: MarketingLocale) {
  return getMarketingLocaleBundle(locale).imprintChrome;
}
