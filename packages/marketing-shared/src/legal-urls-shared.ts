/**
 * Resolve absolute marketing origin for legal pages (privacy, imprint, terms).
 * Pure — callers pass env values from product or marketing-web.
 */

import { withMarketingLocalePath } from "./locale-path-shared";
import type { MarketingLocale } from "./locale-shared";
import { normalizeOrigin } from "./origins-shared";
import { DEFAULT_MARKETING_SITE_ORIGIN, MARKETING_PATHS } from "./paths-shared";
import {
  type CaptainThemePreference,
  withThemeQueryParam,
} from "./theme-shared";

/** Production public website — legal pages live here. */
export const PRODUCTION_MARKETING_ORIGIN = "https://www.westara.io";

export type MarketingLegalHrefs = {
  privacyHref: string;
  imprintHref: string;
  termsHref: string;
};

export type MarketingHandoffOptions = {
  theme?: CaptainThemePreference | string | null;
  locale?: MarketingLocale | string | null;
};

/** Put the locale in the path and keep theme as a query param. */
export function withMarketingHandoffQueryParams(
  href: string,
  options?: MarketingHandoffOptions | null,
): string {
  if (!href || !options) return href;
  const withLocale = withMarketingLocalePath(href, options.locale);
  return withThemeQueryParam(withLocale, options.theme);
}

/**
 * Prefer cutover / public marketing URL; production product defaults to www.westara.io;
 * local dual-serve falls back to marketing-web on :3004.
 */
export function resolveMarketingLegalBaseOrigin(input: {
  /** MARKETING_SITE_URL (cutover) when set. */
  marketingSiteUrl?: string | null;
  /** NEXT_PUBLIC_MARKETING_SITE_URL when set. */
  publicMarketingSiteUrl?: string | null;
  /** Product public origin (NEXTAUTH_URL) for host-based production default. */
  productPublicOrigin?: string | null;
  /** process.env.NODE_ENV */
  nodeEnv?: string | null;
}): string {
  const cutover = normalizeOrigin(input.marketingSiteUrl);
  if (cutover) return cutover;

  const pub = normalizeOrigin(input.publicMarketingSiteUrl);
  if (pub) return pub;

  const product = normalizeOrigin(input.productPublicOrigin);
  if (
    product.includes("westara.io") ||
    product.includes("westara.vercel.app")
  ) {
    return PRODUCTION_MARKETING_ORIGIN;
  }

  if (input.nodeEnv === "production") {
    return PRODUCTION_MARKETING_ORIGIN;
  }

  return DEFAULT_MARKETING_SITE_ORIGIN;
}

export function marketingLegalHrefs(baseOrigin: string): MarketingLegalHrefs {
  const base = normalizeOrigin(baseOrigin) || baseOrigin.replace(/\/$/, "");
  return {
    privacyHref: `${base}${MARKETING_PATHS.privacy}`,
    imprintHref: `${base}${MARKETING_PATHS.imprint}`,
    termsHref: `${base}${MARKETING_PATHS.terms}`,
  };
}

/** Legal URLs with optional theme + locale handoff for product → marketing jumps. */
export function marketingLegalHrefsWithHandoff(
  baseOrigin: string,
  options?: MarketingHandoffOptions | null,
): MarketingLegalHrefs {
  const base = marketingLegalHrefs(baseOrigin);
  if (!options?.theme && !options?.locale) return base;
  return {
    privacyHref: withMarketingHandoffQueryParams(base.privacyHref, options),
    imprintHref: withMarketingHandoffQueryParams(base.imprintHref, options),
    termsHref: withMarketingHandoffQueryParams(base.termsHref, options),
  };
}

export type StripeCheckoutLegalLocale = "en" | "de";

/**
 * Stripe Checkout custom_text.submit — short reminder only.
 * Full § 356 Abs. 5 dual-element consent is collected in-app (Review & pay) before
 * session create; keep this under Stripe length limits and avoid a second legal essay.
 */
const SECTION_19_CHECKOUT_DE =
  "Endpreise. Gemäß § 19 UStG (Kleinunternehmerregelung) wird keine Umsatzsteuer berechnet.";

const SECTION_19_CHECKOUT_EN =
  "Final prices. No VAT is charged under Section 19 UStG (German small business scheme).";

export function stripeCheckoutLegalSubmitMessage(
  legal: MarketingLegalHrefs,
  locale: StripeCheckoutLegalLocale = "en",
): string {
  // Option A: German checkout uses the German §19 sentence. Every other
  // locale uses this English sentence (callers pass "en" unless locale is de).
  if (locale === "de") {
    return `Mit Zahlung akzeptieren Sie die AGB (${legal.termsHref}) und den Datenschutz (${legal.privacyHref}). EU/EWR: 14 Tage Widerruf (Details in den AGB). Vorzeitiger Start digitaler Dienste nur nach der Bestätigung im Produkt (§ 356 Abs. 5 BGB). ${SECTION_19_CHECKOUT_DE}`;
  }
  return `By paying you agree to the Terms (${legal.termsHref}) and Privacy Policy (${legal.privacyHref}). EU/EEA: 14-day withdrawal (details in the Terms). Early start of digital services only after the in-product confirmation (§ 356(5) BGB). ${SECTION_19_CHECKOUT_EN}`;
}
