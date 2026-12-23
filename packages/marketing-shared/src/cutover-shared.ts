/**
 * Soft cutover: product redirects public marketing pages to marketing-web
 * only when MARKETING_SITE_URL is explicitly configured (not localhost default).
 */

import { marketingPageUrl } from "./marketing-urls-shared";
import { joinOriginPath, normalizeOrigin } from "./origins-shared";
import {
  MARKETING_PATHS,
  type MarketingPageId,
  PRODUCT_PATHS,
} from "./paths-shared";
import {
  type CaptainThemePreference,
  mergeThemeIntoSearch,
} from "./theme-shared";

/** True when env provides a usable absolute origin (cutover armed). */
export function isMarketingCutoverEnabled(
  envValue: string | null | undefined,
): boolean {
  return Boolean(normalizeOrigin(envValue));
}

/**
 * Permanent (308) cutover is opt-in — default temporary (307) so mis-set env is reversible.
 * MARKETING_CUTOVER_PERMANENT=true|1|yes
 */
export function shouldUsePermanentMarketingCutover(
  envValue: string | null | undefined,
): boolean {
  const normalized = envValue?.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes";
}

/**
 * Resolve marketing origin from a single env string.
 * Returns null when cutover should not run (unset or invalid).
 * Product cutover should pass only MARKETING_SITE_URL (not product public URL).
 */
export function resolveConfiguredMarketingSiteOrigin(
  primary: string | null | undefined,
  /** @deprecated Prefer a single cutover env. Kept for pure helpers/tests. */
  secondary?: string | null | undefined,
): string | null {
  const origin = normalizeOrigin(primary) || normalizeOrigin(secondary);
  return origin || null;
}

/** True when both origins normalize to the same host (would loop on cutover). */
export function isSameSiteOrigin(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = normalizeOrigin(a);
  const right = normalizeOrigin(b);
  return Boolean(left && right && left === right);
}

/** Product public path → marketing page id for cutover redirects. */
export const PRODUCT_PUBLIC_TO_MARKETING_PAGE = {
  [PRODUCT_PATHS.welcome]: "home",
  "/": "home",
  [PRODUCT_PATHS.plans]: "plans",
  [PRODUCT_PATHS.help]: "help",
} as const satisfies Record<string, MarketingPageId>;

export type ProductPublicMarketingPath =
  keyof typeof PRODUCT_PUBLIC_TO_MARKETING_PAGE;

export function isProductPublicMarketingPath(
  path: string,
): path is ProductPublicMarketingPath {
  return path in PRODUCT_PUBLIC_TO_MARKETING_PAGE;
}

export type MarketingCutoverRedirectOptions = {
  /** Include leading `?` (e.g. `?q=grok-privacy&item=start-what`). */
  search?: string | null;
  /** Include leading `#` when non-empty. */
  hash?: string | null;
  /**
   * Product app origin (NEXTAUTH_URL / AUTH_URL). When equal to marketing origin,
   * cutover is refused to avoid redirect loops.
   */
  productOrigin?: string | null;
  /** Hand off display mode when product redirects public pages → www. */
  theme?: CaptainThemePreference | string | null;
};

function normalizeHashSuffix(hash: string | null | undefined): string {
  const value = hash?.trim();
  if (!value) return "";
  if (value.startsWith("#")) return value;
  return `#${value}`;
}

/**
 * Absolute marketing URL for a product public path, or null if cutover off /
 * unknown path / same-origin as product (loop guard).
 * Preserves query/hash so deep links like `/help?q=…` survive the redirect.
 */
export function buildMarketingCutoverRedirectUrl(
  marketingOriginEnv: string | null | undefined,
  productPath: string,
  options?: MarketingCutoverRedirectOptions,
): string | null {
  const origin = normalizeOrigin(marketingOriginEnv);
  if (!origin) return null;
  if (isSameSiteOrigin(origin, options?.productOrigin)) return null;
  if (!isProductPublicMarketingPath(productPath)) return null;
  const page = PRODUCT_PUBLIC_TO_MARKETING_PAGE[productPath];
  const base = marketingPageUrl(origin, page);
  const search = mergeThemeIntoSearch(options?.search, options?.theme);
  return `${base}${search}${normalizeHashSuffix(options?.hash)}`;
}

/**
 * Build search string from a flat record of string values (Next searchParams-friendly).
 */
export function buildSearchSuffixFromParams(
  params: Record<string, string | string[] | undefined> | null | undefined,
): string {
  if (!params) return "";
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value == null) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item != null && item !== "") qs.append(key, item);
      }
    } else if (value !== "") {
      qs.set(key, value);
    }
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : "";
}

/** Map marketing page id → product legacy path (dual-serve only). */
export function productLegacyPathForMarketingPage(
  page: MarketingPageId,
): string | null {
  switch (page) {
    case "home":
      return PRODUCT_PATHS.welcome;
    case "plans":
      return PRODUCT_PATHS.plans;
    case "help":
      return PRODUCT_PATHS.help;
    case "features":
    case "press":
    case "privacy":
    case "imprint":
    case "terms":
    case "sampleHousehold":
    case "haushaltsbuchApp":
    case "netWorthTrackerEurope":
    case "privacyFirstPersonalFinanceEurope":
    case "news":
    case "changelog":
    case "security":
    case "contact":
    case "developers":
    case "recommend":
      // Marketing-only (press, legal, Phase 2 pages) — no product dual-serve path.
      return null;
    default: {
      const _exhaustive: never = page;
      return _exhaustive;
    }
  }
}

/** Sanity: marketing paths remain the cutover targets. */
export function marketingPathForCutoverPage(page: MarketingPageId): string {
  return MARKETING_PATHS[page];
}

/** Join marketing origin + path for absolute same-site links (e.g. legal). */
export function absoluteMarketingPath(
  marketingOrigin: string,
  path: string,
): string {
  return joinOriginPath(marketingOrigin, path);
}
