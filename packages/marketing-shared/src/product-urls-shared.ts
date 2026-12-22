/**
 * Absolute (or relative) deep-links from marketing-web → captain-web.
 * Auth and checkout always target the product origin — never reimplemented on www.
 */

import {
  CAPTAIN_LOCALE_QUERY_PARAM,
  type MarketingLocale,
  parseMarketingLocale,
} from "./locale-shared";
import { joinOriginPath } from "./origins-shared";
import { PRODUCT_PATHS } from "./paths-shared";
import {
  CAPTAIN_THEME_QUERY_PARAM,
  type CaptainThemePreference,
  parseThemePreference,
} from "./theme-shared";

export type ProductPaidPlanHighlight = "saas_pro" | "saas_family";

/** Catalog plan ids used on public marketing CTAs. */
export type ProductSignUpPlanId = "saas_free" | "saas_pro" | "saas_family";

/** Wire `?plan=` values (billing highlight aliases map onto these). */
export type ProductSignUpPlanQuery = "free" | "solo" | "family";

/** Checkout attribution for public marketing CTAs. */
export const MARKETING_AUTH_SOURCE = "marketing_site";

/**
 * Request header: marketing-web proxy copies inbound search so RSC CTAs
 * can forward sanitized `utm_*` / `ref` / `code` without `useSearchParams`.
 */
export const CAPTAIN_AUTH_HANDOFF_SEARCH_HEADER = "x-captain-handoff-search";

const FIRST_PARTY_TOKEN_RE = /^[a-z0-9_-]{1,32}$/;
const UTM_VALUE_RE = /^[a-zA-Z0-9._-]{1,64}$/;
const SOURCE_VALUE_RE = /^[a-z0-9_]{1,32}$/;
const HANDOFF_SEARCH_MAX_CHARS = 512;

export const PRODUCT_AUTH_UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

export type ProductAuthUtmKey = (typeof PRODUCT_AUTH_UTM_KEYS)[number];

export type ProductAuthHandoffQuery = {
  ref?: string;
  code?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
};

export type ProductAuthHandoffInput =
  | URLSearchParams
  | string
  | Readonly<Record<string, string | string[] | undefined | null>>
  | ProductAuthHandoffQuery
  | null
  | undefined;

export type ProductAuthDeepLinkOptions = {
  callbackUrl?: string | null;
  /** Hand off theme preference when parent-domain cookies are unavailable. */
  theme?: CaptainThemePreference | string | null;
  /** Hand off the page language when the next request drops Accept-Language. */
  locale?: MarketingLocale | string | null;
};

export type ProductSignUpDeepLinkOptions = ProductAuthDeepLinkOptions & {
  /** Catalog id or wire alias (`free` / `solo` / `family` / `pro`). */
  plan?: ProductSignUpPlanId | ProductSignUpPlanQuery | string | null;
  /** Billing checkout source — defaults to `marketing_site` when `plan` is set. */
  source?: string | null;
  /** Inbound marketing search (`utm_*`, `ref`, `code`) — sanitized. */
  handoff?: ProductAuthHandoffInput;
  ref?: string | null;
  code?: string | null;
};

function planQueryParam(plan: ProductPaidPlanHighlight): "solo" | "family" {
  return plan === "saas_family" ? "family" : "solo";
}

function themeQueryValue(
  theme: CaptainThemePreference | string | null | undefined,
): string | undefined {
  return parseThemePreference(theme) ?? undefined;
}

function localeQueryValue(
  locale: MarketingLocale | string | null | undefined,
): string | undefined {
  return parseMarketingLocale(locale) ?? undefined;
}

function firstParamValue(value: string | string[] | null | undefined): string {
  if (Array.isArray(value)) return value[0]?.trim() ?? "";
  return value?.trim() ?? "";
}

function toSearchParams(input: ProductAuthHandoffInput): URLSearchParams {
  if (!input) return new URLSearchParams();
  if (typeof input === "string") {
    const raw = input
      .trim()
      .replace(/^\?/, "")
      .slice(0, HANDOFF_SEARCH_MAX_CHARS);
    return new URLSearchParams(raw);
  }
  if (input instanceof URLSearchParams) {
    const raw = input.toString().slice(0, HANDOFF_SEARCH_MAX_CHARS);
    return new URLSearchParams(raw);
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    const first = firstParamValue(value);
    if (first) params.set(key, first);
  }
  return params;
}

/** First-party `ref` / `code` — lowercase `[a-z0-9_-]{1,32}`. */
export function sanitizeFirstPartyToken(
  value: string | null | undefined,
): string | undefined {
  const normalized = value?.trim().toLowerCase() ?? "";
  if (!FIRST_PARTY_TOKEN_RE.test(normalized)) return undefined;
  return normalized;
}

function sanitizeUtmValue(
  value: string | null | undefined,
): string | undefined {
  const normalized = value?.trim() ?? "";
  if (!UTM_VALUE_RE.test(normalized)) return undefined;
  return normalized;
}

/** Checkout/signup `source` — snake_case token or undefined. */
export function sanitizeAuthSource(
  value: string | null | undefined,
): string | undefined {
  const normalized = value?.trim().toLowerCase() ?? "";
  if (!SOURCE_VALUE_RE.test(normalized)) return undefined;
  return normalized;
}

function sourceQueryValue(source: string | null | undefined): string {
  return sanitizeAuthSource(source) ?? MARKETING_AUTH_SOURCE;
}

/**
 * Parse `?plan=` from marketing → product sign-up.
 * Accepts catalog ids and billing aliases; unknown → null.
 */
export function parseProductSignUpPlanQuery(
  value: string | null | undefined,
): ProductSignUpPlanQuery | null {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return null;
  if (normalized === "free" || normalized === "saas_free") return "free";
  if (normalized === "family" || normalized === "saas_family") return "family";
  if (
    normalized === "solo" ||
    normalized === "pro" ||
    normalized === "saas_pro"
  ) {
    return "solo";
  }
  return null;
}

export function productSignUpPlanQueryParam(
  plan: ProductSignUpPlanId | ProductSignUpPlanQuery | string,
): ProductSignUpPlanQuery | undefined {
  return parseProductSignUpPlanQuery(plan) ?? undefined;
}

/** Keep `utm_*` + `ref` + `code`; drop everything else. */
export function sanitizeProductAuthHandoffQuery(
  input: ProductAuthHandoffInput,
): ProductAuthHandoffQuery {
  const params = toSearchParams(input);
  const handoff: ProductAuthHandoffQuery = {};

  const ref = sanitizeFirstPartyToken(params.get("ref"));
  const code = sanitizeFirstPartyToken(params.get("code"));
  if (ref) handoff.ref = ref;
  if (code) handoff.code = code;

  for (const key of PRODUCT_AUTH_UTM_KEYS) {
    const value = sanitizeUtmValue(params.get(key));
    if (value) handoff[key] = value;
  }

  return handoff;
}

function mergeSignUpHandoff(
  options?: ProductSignUpDeepLinkOptions,
): ProductAuthHandoffQuery {
  const fromInbound = sanitizeProductAuthHandoffQuery(options?.handoff);
  const ref = sanitizeFirstPartyToken(options?.ref) ?? fromInbound.ref;
  const code = sanitizeFirstPartyToken(options?.code) ?? fromInbound.code;
  return {
    ...fromInbound,
    ...(ref ? { ref } : {}),
    ...(code ? { code } : {}),
  };
}

/** Product sign-in. Optional callbackUrl is a product-relative path (e.g. /bridge). */
export function productLoginUrl(
  productOrigin: string,
  options?: ProductAuthDeepLinkOptions,
): string {
  return joinOriginPath(productOrigin, PRODUCT_PATHS.login, {
    callbackUrl: options?.callbackUrl ?? undefined,
    [CAPTAIN_THEME_QUERY_PARAM]: themeQueryValue(options?.theme),
    [CAPTAIN_LOCALE_QUERY_PARAM]: localeQueryValue(options?.locale),
  });
}

/** Product registration — optional plan + first-party campaign handoff. */
export function productSignUpUrl(
  productOrigin: string,
  options?: ProductSignUpDeepLinkOptions,
): string {
  const plan = productSignUpPlanQueryParam(options?.plan ?? "");
  const handoff = mergeSignUpHandoff(options);
  return joinOriginPath(productOrigin, PRODUCT_PATHS.signUp, {
    callbackUrl: options?.callbackUrl ?? undefined,
    plan,
    source: plan ? sourceQueryValue(options?.source) : undefined,
    ref: handoff.ref,
    code: handoff.code,
    utm_source: handoff.utm_source,
    utm_medium: handoff.utm_medium,
    utm_campaign: handoff.utm_campaign,
    utm_content: handoff.utm_content,
    utm_term: handoff.utm_term,
    [CAPTAIN_THEME_QUERY_PARAM]: themeQueryValue(options?.theme),
    [CAPTAIN_LOCALE_QUERY_PARAM]: localeQueryValue(options?.locale),
  });
}

/**
 * Tarif / billing settings with plan highlight — Stripe/checkout lives on product.
 * Logged-in upgrade only. Public marketing CTAs must use `productSignUpUrl`.
 * `source` should match billing checkout attribution (e.g. plans_page, marketing_site).
 */
export function productHouseholdUpgradeUrl(
  productOrigin: string,
  options: {
    plan: ProductPaidPlanHighlight;
    source?: string | null;
    offerSlug?: string | null;
    utmCampaign?: string | null;
    theme?: CaptainThemePreference | string | null;
  },
): string {
  return joinOriginPath(productOrigin, PRODUCT_PATHS.billing, {
    plan: planQueryParam(options.plan),
    source: options.source?.trim() || "plans_page",
    offer: options.offerSlug ?? undefined,
    utm_campaign: options.utmCampaign ?? undefined,
    [CAPTAIN_THEME_QUERY_PARAM]: themeQueryValue(options.theme),
  });
}

/** Legacy product path — cutover maps this to marketing home (`/`). */
export function productWelcomeUrl(productOrigin: string): string {
  return joinOriginPath(productOrigin, PRODUCT_PATHS.welcome);
}

export function productHelpUrl(
  productOrigin: string,
  options?: { q?: string | null },
): string {
  return joinOriginPath(productOrigin, PRODUCT_PATHS.help, {
    q: options?.q ?? undefined,
  });
}
