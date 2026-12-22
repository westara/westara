/**
 * The product app has no public AGB. `/terms` and `/{locale}/terms` go to the
 * marketing terms page instead of the login wall.
 */

import {
  MARKETING_LOCALES,
  type MarketingLocale,
  marketingLegalHrefs,
  marketingPublicPath,
  normalizeOrigin,
  resolveMarketingLegalBaseOrigin,
} from "@captain/marketing-shared";

const LOCALE_SET = new Set<string>(MARKETING_LOCALES);

export type ProductTermsRedirect = {
  url: string;
  status: 307 | 308;
};

/** `/terms` or a catalog locale prefix such as `/en/terms`. */
export function matchProductTermsPath(path: string): {
  locale: MarketingLocale | null;
} | null {
  const normalized =
    path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  if (normalized === "/terms") return { locale: null };
  const slash = normalized.indexOf("/", 1);
  if (slash <= 1) return null;
  const locale = normalized.slice(1, slash);
  if (normalized.slice(slash) !== "/terms") return null;
  if (!LOCALE_SET.has(locale)) return null;
  return { locale: locale as MarketingLocale };
}

export function productTermsRedirect(input: {
  path: string;
  requestOrigin: string;
  marketingSiteUrl?: string | null;
  publicMarketingSiteUrl?: string | null;
  productPublicOrigin?: string | null;
  nodeEnv?: string | null;
  search?: string | null;
  permanent?: boolean;
}): ProductTermsRedirect | null {
  const match = matchProductTermsPath(input.path);
  if (!match) return null;

  const base = resolveMarketingLegalBaseOrigin({
    marketingSiteUrl: input.marketingSiteUrl,
    publicMarketingSiteUrl: input.publicMarketingSiteUrl,
    productPublicOrigin: input.productPublicOrigin,
    nodeEnv: input.nodeEnv,
  });
  const url = new URL(marketingLegalHrefs(base).termsHref);
  const requestOrigin = normalizeOrigin(input.requestOrigin);
  const targetOrigin = normalizeOrigin(url.origin);
  if (requestOrigin && targetOrigin && requestOrigin === targetOrigin) {
    return null;
  }

  if (match.locale) {
    url.pathname = marketingPublicPath(url.pathname, match.locale);
  }
  if (input.search) {
    const params = new URLSearchParams(
      input.search.startsWith("?") ? input.search.slice(1) : input.search,
    );
    for (const [key, value] of params) {
      if (key === "locale") continue;
      url.searchParams.append(key, value);
    }
  }

  return {
    url: url.toString(),
    status: input.permanent ? 308 : 307,
  };
}
