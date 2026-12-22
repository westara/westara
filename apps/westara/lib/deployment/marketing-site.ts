/**
 * Product-side marketing website origin + soft cutover.
 * When MARKETING_SITE_URL is set (and ≠ product origin), public marketing pages
 * redirect to marketing-web.
 */
import "server-only";

import {
  buildMarketingCutoverRedirectUrl,
  CAPTAIN_THEME_COOKIE,
  lastValidThemeCookieValue,
  type MarketingCutoverRedirectOptions,
  normalizeOrigin,
  resolveConfiguredMarketingSiteOrigin,
  shouldUsePermanentMarketingCutover,
} from "@captain/marketing-shared";
import { cookies } from "next/headers";
import { permanentRedirect, redirect } from "next/navigation";

import {
  isStandalonePwaRequest,
  standaloneSignalFromSearch,
} from "@/lib/deployment/pwa-standalone";

/** Product public origin for same-origin cutover loop guard. */
function productPublicOrigin(): string {
  return (
    normalizeOrigin(process.env.NEXTAUTH_URL) ||
    normalizeOrigin(process.env.AUTH_URL) ||
    ""
  );
}

/**
 * Explicitly configured marketing origin for cutover, or null when off / invalid.
 * **Only** `MARKETING_SITE_URL` arms cutover (not NEXT_PUBLIC_*).
 * Does not default to localhost — unset means dual-serve product landing.
 */
export function getConfiguredMarketingSiteOrigin(): string | null {
  const origin = resolveConfiguredMarketingSiteOrigin(
    process.env.MARKETING_SITE_URL,
  );
  if (!origin) return null;
  // Same host as product would loop public routes — refuse.
  if (productPublicOrigin() && origin === productPublicOrigin()) {
    return null;
  }
  return origin;
}

/**
 * Absolute URL on marketing-web for a product public path, or null if cutover off.
 * @param productPath e.g. `/welcome`, `/plans`, `/`, `/help`
 * @param options search/hash to preserve deep links (e.g. help `?q=`)
 *
 * Reads theme preference cookie so www opens in the same mode as the app.
 */
export async function getMarketingCutoverRedirectUrl(
  productPath: string,
  options?: Omit<MarketingCutoverRedirectOptions, "productOrigin">,
): Promise<string | null> {
  if (
    await isStandalonePwaRequest({
      sourceQuery: standaloneSignalFromSearch(options?.search),
    })
  ) {
    return null;
  }

  let theme = options?.theme;
  if (theme == null) {
    try {
      const cookieStore = await cookies();
      theme =
        lastValidThemeCookieValue(
          cookieStore.getAll(CAPTAIN_THEME_COOKIE).map((entry) => entry.value),
        ) ?? cookieStore.get(CAPTAIN_THEME_COOKIE)?.value;
    } catch {
      /* cookies() unavailable outside a request */
    }
  }

  return buildMarketingCutoverRedirectUrl(
    process.env.MARKETING_SITE_URL,
    productPath,
    {
      ...options,
      theme,
      productOrigin: productPublicOrigin() || undefined,
    },
  );
}

/**
 * Soft cutover redirect: temporary (307) by default; permanent (308) only when
 * MARKETING_CUTOVER_PERMANENT=true (durable www cutover).
 */
export function redirectToMarketingSite(absoluteMarketingUrl: string): never {
  if (
    shouldUsePermanentMarketingCutover(process.env.MARKETING_CUTOVER_PERMANENT)
  ) {
    permanentRedirect(absoluteMarketingUrl);
  }
  redirect(absoluteMarketingUrl);
}
