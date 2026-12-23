/**
 * Public marketing URLs.
 * English is the bare path (`/`, `/plans`) and x-default.
 * German is `/de/…`. The other nine catalog languages use the same prefix
 * and stay reachable, but they are not indexable until that market launches.
 * `?locale=` is only a legacy handoff: it 301s to the clean path.
 */

import {
  CAPTAIN_LOCALE_QUERY_PARAM,
  MARKETING_LOCALE_COOKIE,
  MARKETING_LOCALES,
  type MarketingLocale,
  parseMarketingLocale,
  pickMarketingLocaleFromAcceptLanguage,
} from "./locale-shared";
import { MARKETING_PATHS, type MarketingPageId } from "./paths-shared";

/** Languages promotion feeds today. hreflang and the sitemap list only these. */
export const MARKETING_INDEXABLE_LOCALES = ["en", "de"] as const;

export type MarketingIndexableLocale =
  (typeof MARKETING_INDEXABLE_LOCALES)[number];

const INDEXABLE_LOCALE_SET = new Set<string>(MARKETING_INDEXABLE_LOCALES);
const PUBLIC_LOCALE_SET = new Set<string>(MARKETING_LOCALES);

const STATIC_PATH_PREFIXES = [
  "/api/",
  "/_next/",
  "/brand/",
  "/phase2/",
  "/stats/",
  "/institutions/",
  "/favicon",
] as const;

export function isMarketingIndexableLocale(
  locale: string | null | undefined,
): locale is MarketingIndexableLocale {
  return locale != null && INDEXABLE_LOCALE_SET.has(locale);
}

function normalizePathname(pathname: string): string {
  if (!pathname) return "/";
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (withSlash.length > 1 && withSlash.endsWith("/")) {
    return withSlash.slice(0, -1);
  }
  return withSlash;
}

/** First path segment when it is a catalog locale, including `en`. */
export function marketingLocalePrefix(
  pathname: string,
): MarketingLocale | null {
  const segment = normalizePathname(pathname).split("/")[1] ?? "";
  if (!segment || !PUBLIC_LOCALE_SET.has(segment)) return null;
  return segment as MarketingLocale;
}

export type SplitMarketingLocalePath = {
  locale: MarketingLocale;
  /** Page path without a locale prefix. Home is `/`. */
  path: string;
};

/** Split `/de/plans` into `{ locale: "de", path: "/plans" }`. Bare paths are English. */
export function splitMarketingLocalePath(
  pathname: string,
): SplitMarketingLocalePath {
  const current = normalizePathname(pathname);
  const prefix = marketingLocalePrefix(current);
  if (!prefix || prefix === "en") {
    if (prefix === "en") {
      const rest = current.split("/").slice(2).join("/");
      return { locale: "en", path: rest ? `/${rest}` : "/" };
    }
    return { locale: "en", path: current };
  }
  const rest = current.split("/").slice(2).join("/");
  return { locale: prefix, path: rest ? `/${rest}` : "/" };
}

/**
 * Public path for a locale. English stays unprefixed.
 * Hash and query on `path` are kept (`/#how` → `/de#how`).
 */
export function marketingPublicPath(
  path: string,
  locale: MarketingLocale | string | null | undefined,
): string {
  const parsed = parseMarketingLocale(locale) ?? "en";
  const hashAt = path.indexOf("#");
  const hash = hashAt >= 0 ? path.slice(hashAt) : "";
  const beforeHash = hashAt >= 0 ? path.slice(0, hashAt) : path;
  const queryAt = beforeHash.indexOf("?");
  const search = queryAt >= 0 ? beforeHash.slice(queryAt) : "";
  const pathname = queryAt >= 0 ? beforeHash.slice(0, queryAt) : beforeHash;
  const bare = splitMarketingLocalePath(pathname || "/").path;
  if (parsed === "en") {
    return `${bare}${search}${hash}`;
  }
  if (bare === "/") return `/${parsed}${search}${hash}`;
  return `/${parsed}${bare}${search}${hash}`;
}

/** Absolute or relative marketing href with the locale in the path, not `?locale=`. */
export function withMarketingLocalePath(
  href: string,
  locale: MarketingLocale | string | null | undefined,
): string {
  const parsed = parseMarketingLocale(locale);
  if (!parsed || !href) return href;
  try {
    const relative = !href.startsWith("http");
    const url = relative
      ? new URL(href, "http://local.invalid")
      : new URL(href);
    url.pathname = marketingPublicPath(url.pathname || "/", parsed);
    url.searchParams.delete(CAPTAIN_LOCALE_QUERY_PARAM);
    if (relative) return `${url.pathname}${url.search}${url.hash}`;
    return url.toString();
  } catch {
    return href;
  }
}

export type MarketingLocaleRedirect = {
  pathname: string;
  /** Includes the leading `?`, or empty when no query remains. */
  search: string;
};

/** German-first help articles; other locales 301 here. */
export const DE_ONLY_HELP_PATHS = [
  "/help/export-kontoauszug",
  "/help/export-vorlage",
  "/help/guide-csv-camt-import",
  "/help/guide-bargeld-konto",
] as const;

const DE_ONLY_HELP_PATH_SET = new Set<string>(DE_ONLY_HELP_PATHS);

/**
 * 301 target for legacy locale URLs.
 * `?locale=` and `/en/…` move to the clean path. A correct `/de/…` URL returns null.
 * The German-only Haushaltsbuch landing always lands on `/de/haushaltsbuch-app`.
 * German-only help articles always land on `/de/help/…`.
 */
export function marketingLocaleRedirect(
  pathname: string,
  search: URLSearchParams | string,
): MarketingLocaleRedirect | null {
  const incoming = new URLSearchParams(
    typeof search === "string"
      ? search.startsWith("?")
        ? search.slice(1)
        : search
      : search.toString(),
  );
  const currentPath = normalizePathname(pathname);
  const prefix = marketingLocalePrefix(currentPath);
  const split = splitMarketingLocalePath(currentPath);
  const queryLocale = parseMarketingLocale(
    incoming.get(CAPTAIN_LOCALE_QUERY_PARAM),
  );

  let bare = split.path;
  let targetLocale: MarketingLocale = queryLocale ?? split.locale;
  if (
    bare === MARKETING_PATHS.haushaltsbuchApp ||
    currentPath === MARKETING_PATHS.haushaltsbuchApp
  ) {
    bare = MARKETING_PATHS.haushaltsbuchApp;
    targetLocale = "de";
  }
  if (bare === MARKETING_PATHS.netWorthTrackerEurope) {
    // English-only page: every language prefix lands on the bare path.
    targetLocale = "en";
  }
  if (DE_ONLY_HELP_PATH_SET.has(bare)) {
    targetLocale = "de";
  }

  const destPath = normalizePathname(marketingPublicPath(bare, targetLocale));
  const nextParams = new URLSearchParams(incoming);
  nextParams.delete(CAPTAIN_LOCALE_QUERY_PARAM);
  const destSearch = nextParams.toString();
  const pathChanged = destPath !== currentPath;
  const searchChanged = destSearch !== incoming.toString();
  const englishPrefix = prefix === "en";
  if (!pathChanged && !searchChanged && !englishPrefix) return null;
  if (!pathChanged && !searchChanged) return null;
  return {
    pathname: destPath,
    search: destSearch ? `?${destSearch}` : "",
  };
}

/** Non-English prefixed URL that the proxy rewrites onto the unprefixed page. */
export function marketingLocaleRewritePath(pathname: string): string | null {
  const prefix = marketingLocalePrefix(pathname);
  if (!prefix || prefix === "en") return null;
  return splitMarketingLocalePath(pathname).path;
}

/** Bare paths with no translated twin, or that only forward to another page. */
const FIXED_LANGUAGE_PATHS: readonly string[] = [
  MARKETING_PATHS.netWorthTrackerEurope,
];
const FORWARD_ONLY_PREFIX = "/e/";

/** Search and link-preview robots always get the URL they asked for. */
const ROBOT_UA_RE =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|embedly|preview|lighthouse/i;

export type MarketingVisitorLocaleInput = {
  pathname: string;
  /** The language this person picked, or carried over from the app. */
  cookieLocale?: string | null;
  acceptLanguage?: string | null;
  userAgent?: string | null;
};

/**
 * Where a visitor who opens an English URL should land.
 *
 * Only the bare (English) URL is open to this: it is also x-default. A URL
 * with a language in it is a clear request and stays. A picked language beats
 * the browser language. Returns null when the visitor is already right.
 */
export function marketingVisitorLocalePath(
  input: MarketingVisitorLocaleInput,
): string | null {
  const path = normalizePathname(input.pathname);
  if (marketingLocalePrefix(path)) return null;
  if (isStaticMarketingHref(path) || path === "/api") return null;
  if (path.startsWith(FORWARD_ONLY_PREFIX)) return null;
  if (FIXED_LANGUAGE_PATHS.includes(path)) return null;
  if (ROBOT_UA_RE.test(input.userAgent ?? "")) return null;
  const locale =
    parseMarketingLocale(input.cookieLocale) ??
    pickMarketingLocaleFromAcceptLanguage(input.acceptLanguage);
  if (!locale || locale === "en") return null;
  return marketingPublicPath(path, locale);
}

/** `?locale=` or `/en/…`: the language someone asked for by name. */
export function marketingRequestedLocale(
  pathname: string,
  search: URLSearchParams,
): MarketingLocale | null {
  return (
    parseMarketingLocale(search.get(CAPTAIN_LOCALE_QUERY_PARAM)) ??
    (marketingLocalePrefix(pathname) === "en" ? "en" : null)
  );
}

/**
 * Pre-paint fallback for in-app browsers that send `Accept-Language: en` on a
 * phone set to another language. Same rules as `marketingVisitorLocalePath`:
 * a picked language wins, and links inside the site are never moved.
 */
export function buildMarketingLocaleBootstrapScriptSource(): string {
  const codes = MARKETING_LOCALES.join("|");
  const fixed = JSON.stringify(FIXED_LANGUAGE_PATHS);
  return `(function(){try{var p=location.pathname.replace(/\\/+$/,"")||"/";if(document.documentElement.lang!=="en"||/^\\/(${codes})(\\/|$)/.test(p)||${fixed}.indexOf(p)>-1)return;if(/(?:^|; )${MARKETING_LOCALE_COOKIE}=(${codes})\\b/i.test(document.cookie))return;if(document.referrer&&new URL(document.referrer).origin===location.origin)return;var list=(navigator.languages&&navigator.languages.length)?navigator.languages:[navigator.language||""];for(var i=0;i<list.length;i++){var tag=String(list[i]||"").toLowerCase().split(/[-_]/)[0];if(!/^(${codes})$/.test(tag))continue;if(tag!=="en")location.replace("/"+tag+(p==="/"?"":p)+location.search+location.hash);return}}catch(e){}})();`;
}

function isStaticMarketingHref(path: string): boolean {
  const bare = path.split(/[?#]/)[0] ?? path;
  if (STATIC_PATH_PREFIXES.some((prefix) => bare.startsWith(prefix))) {
    return true;
  }
  return /\.[a-z0-9]{2,5}$/i.test(bare);
}

/**
 * Prefix same-site page links in an HTML string.
 * Asset, API, and already-correct paths stay put. English HTML is unchanged.
 */
export function prefixMarketingHtmlHrefs(
  html: string,
  locale: MarketingLocale | string | null | undefined,
): string {
  const parsed = parseMarketingLocale(locale) ?? "en";
  if (parsed === "en" || !html) return html;
  return html.replace(
    /\b(href|action)=(["'])(\/[^"']*)\2/g,
    (full, attr: string, quote: string, value: string) => {
      const bareValue = value.split(/[?#]/)[0] ?? value;
      if (
        value.startsWith("//") ||
        isStaticMarketingHref(value) ||
        FIXED_LANGUAGE_PATHS.includes(bareValue)
      )
        return full;
      const next = marketingPublicPath(value, parsed);
      return `${attr}=${quote}${next}${quote}`;
    },
  );
}

/** Sitemap paths for one page: all 11 languages for home, else English and German, or a single-locale landing. */
export function marketingIndexableSitemapPaths(
  path: string,
  page: MarketingPageId,
): string[] {
  // The home page is the one page indexable in all 11 catalog languages.
  if (page === "home") {
    return MARKETING_LOCALES.map((locale) => marketingPublicPath(path, locale));
  }
  if (page === "haushaltsbuchApp") {
    return [marketingPublicPath(path, "de")];
  }
  // English-only category page: no German twin.
  if (page === "netWorthTrackerEurope") {
    return [marketingPublicPath(path, "en")];
  }
  // English /news is a 307 to /changelog, so only the German page is listed.
  if (page === "news") {
    return [marketingPublicPath(path, "de")];
  }
  return MARKETING_INDEXABLE_LOCALES.map((locale) =>
    marketingPublicPath(path, locale),
  );
}
