/**
 * Client-safe legal + marketing public URLs (billing UI, cookie banner, Brand Lab).
 * Prefer NEXT_PUBLIC_MARKETING_SITE_URL; production defaults to www.westara.io.
 */
import {
  type MarketingHandoffOptions,
  type MarketingLegalHrefs,
  marketingLegalHrefs,
  marketingLegalHrefsWithHandoff,
  marketingPressKitUrl,
  resolveMarketingLegalBaseOrigin,
  withMarketingHandoffQueryParams,
  withThemeQueryParam,
} from "@captain/marketing-shared";

function clientMarketingOrigin(): string {
  return resolveMarketingLegalBaseOrigin({
    publicMarketingSiteUrl: process.env.NEXT_PUBLIC_MARKETING_SITE_URL,
    nodeEnv: process.env.NODE_ENV,
  });
}

export function getClientMarketingOrigin(): string {
  return clientMarketingOrigin();
}

/** Absolute legal paths (no theme/locale). Prefer handoff helpers for UI links. */
export function getClientLegalHrefs(): MarketingLegalHrefs {
  return marketingLegalHrefs(clientMarketingOrigin());
}

/** Legal URLs stamped with current UI theme + language for marketing continuity. */
export function getClientLegalHrefsWithHandoff(
  options?: MarketingHandoffOptions | null,
): MarketingLegalHrefs {
  return marketingLegalHrefsWithHandoff(clientMarketingOrigin(), options);
}

/** Stamp any marketing URL with theme + locale query params. */
export function withClientMarketingHandoff(
  href: string,
  options?: MarketingHandoffOptions | null,
): string {
  return withMarketingHandoffQueryParams(href, options);
}

/** @deprecated Prefer withClientMarketingHandoff */
export function withClientThemeOnMarketingHref(
  href: string,
  theme?: string | null,
): string {
  return withThemeQueryParam(href, theme);
}

/** Public press kit on www (`/press`). */
export function getClientPublicPressKitUrl(
  options?: MarketingHandoffOptions | null,
): string {
  return withMarketingHandoffQueryParams(
    marketingPressKitUrl(clientMarketingOrigin()),
    options,
  );
}

/** @deprecated Prefer `getClientPublicPressKitUrl`. */
export function getClientPublicBrandKitUrl(): string {
  return getClientPublicPressKitUrl();
}
