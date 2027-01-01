/**
 * Public site + legal targets for slim product auth chrome.
 * Story home is the website's `/`. A self-hosted install keeps the product
 * `/welcome` alias (which redirects to login). Installed PWA stays on `/login`.
 * Legal pages always point at marketing-web with theme + locale handoff so
 * new-tab jumps keep mode and language.
 */
import "server-only";

import {
  CAPTAIN_THEME_COOKIE,
  lastValidLocaleCookieValue,
  lastValidThemeCookieValue,
  MARKETING_LOCALE_COOKIE,
  type MarketingLegalHrefs,
  marketingHomeUrl,
  marketingLegalHrefs,
  marketingLegalHrefsWithHandoff,
  resolveMarketingLegalBaseOrigin,
  withLocaleQueryParam,
  withMarketingLocalePath,
  withThemeQueryParam,
} from "@captain/marketing-shared";
import { cookies } from "next/headers";

import { buildCaptainSignOutCallbackUrl } from "@/lib/captain/core/pwa-display-shared";
import { getConfiguredMarketingSiteOrigin } from "@/lib/deployment/marketing-site";
import { isSovereign } from "@/lib/deployment/mode";
import { isStandalonePwaRequest } from "@/lib/deployment/pwa-standalone";

function productPublicOrigin(): string {
  return process.env.NEXTAUTH_URL?.trim() || process.env.AUTH_URL?.trim() || "";
}

function legalBaseOrigin(): string {
  return resolveMarketingLegalBaseOrigin({
    marketingSiteUrl: process.env.MARKETING_SITE_URL,
    publicMarketingSiteUrl: process.env.NEXT_PUBLIC_MARKETING_SITE_URL,
    productPublicOrigin: productPublicOrigin(),
    nodeEnv: process.env.NODE_ENV,
  });
}

export type AuthChromeHrefs = {
  siteHomeHref: string;
} & MarketingLegalHrefs;

export async function getAuthChromeHrefs(): Promise<AuthChromeHrefs> {
  // The logo opens the website even where its redirects are not switched on
  // (local development). A self-hosted install has no website of its own.
  const marketingOrigin =
    getConfiguredMarketingSiteOrigin() ??
    (isSovereign() ? null : legalBaseOrigin());

  let theme: string | undefined;
  let locale: string | undefined;
  try {
    const cookieStore = await cookies();
    theme =
      lastValidThemeCookieValue(
        cookieStore.getAll(CAPTAIN_THEME_COOKIE).map((entry) => entry.value),
      ) ?? cookieStore.get(CAPTAIN_THEME_COOKIE)?.value;
    locale =
      lastValidLocaleCookieValue(
        cookieStore.getAll(MARKETING_LOCALE_COOKIE).map((entry) => entry.value),
      ) ?? cookieStore.get(MARKETING_LOCALE_COOKIE)?.value;
  } catch {
    /* outside request */
  }

  const legal = marketingLegalHrefsWithHandoff(legalBaseOrigin(), {
    theme,
    locale,
  });

  if (await isStandalonePwaRequest()) {
    return {
      siteHomeHref: buildCaptainSignOutCallbackUrl(true),
      ...legal,
    };
  }

  if (marketingOrigin) {
    const home = marketingHomeUrl(marketingOrigin, { theme });
    return {
      siteHomeHref: withMarketingLocalePath(home, locale),
      ...legal,
    };
  }

  return {
    siteHomeHref: withLocaleQueryParam(
      withThemeQueryParam("/welcome", theme),
      locale,
    ),
    ...legal,
  };
}

/**
 * Absolute legal URLs for server-side Stripe / email copy (stable paths,
 * no browser handoff — checkout text should not depend on a transient theme).
 */
export function getProductLegalHrefs(): MarketingLegalHrefs {
  return marketingLegalHrefs(legalBaseOrigin());
}
