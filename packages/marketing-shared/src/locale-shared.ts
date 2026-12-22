/**
 * Marketing locale catalog + resolution.
 * Cookie name matches product for preference continuity.
 */

/**
 * Display catalog for the locale switcher — native names only.
 * Keep in sync with MARKETING_LOCALE_CATALOG keys in locales/catalog.ts.
 */
export const MARKETING_LOCALE_OPTIONS = [
  { code: "en" as const, shortCode: "EN", nativeLabel: "English" },
  { code: "de" as const, shortCode: "DE", nativeLabel: "Deutsch" },
  { code: "es" as const, shortCode: "ES", nativeLabel: "Español" },
  { code: "fr" as const, shortCode: "FR", nativeLabel: "Français" },
  { code: "it" as const, shortCode: "IT", nativeLabel: "Italiano" },
  { code: "pt" as const, shortCode: "PT", nativeLabel: "Português" },
  { code: "nl" as const, shortCode: "NL", nativeLabel: "Nederlands" },
  { code: "da" as const, shortCode: "DA", nativeLabel: "Dansk" },
  { code: "pl" as const, shortCode: "PL", nativeLabel: "Polski" },
  { code: "el" as const, shortCode: "EL", nativeLabel: "Ελληνικά" },
  { code: "ru" as const, shortCode: "RU", nativeLabel: "Русский" },
] as const;

export type MarketingLocaleOption = (typeof MARKETING_LOCALE_OPTIONS)[number];
export type MarketingLocale = MarketingLocaleOption["code"];

export const MARKETING_LOCALES = MARKETING_LOCALE_OPTIONS.map(
  (entry) => entry.code,
) as readonly MarketingLocale[];

export const DEFAULT_MARKETING_LOCALE: MarketingLocale = "en";

const MARKETING_LOCALE_CODE_SET = new Set<string>(
  MARKETING_LOCALE_OPTIONS.map((entry) => entry.code),
);

/** Open Graph `locale` tags (BCP 47 region form). */
const OG_LOCALE_BY_CODE: Record<MarketingLocale, string> = {
  en: "en_US",
  de: "de_DE",
  es: "es_ES",
  fr: "fr_FR",
  it: "it_IT",
  pt: "pt_PT",
  nl: "nl_NL",
  da: "da_DK",
  pl: "pl_PL",
  el: "el_GR",
  ru: "ru_RU",
};

export function getMarketingLocaleOption(
  locale: MarketingLocale,
): MarketingLocaleOption {
  return (
    MARKETING_LOCALE_OPTIONS.find((entry) => entry.code === locale) ??
    MARKETING_LOCALE_OPTIONS[0]
  );
}

export function getMarketingOgLocale(locale: MarketingLocale): string {
  return OG_LOCALE_BY_CODE[locale] ?? OG_LOCALE_BY_CODE.en;
}

/** Alternate OG locales excluding the current one. */
export function getMarketingAlternateOgLocales(
  locale: MarketingLocale,
): string[] {
  return MARKETING_LOCALES.filter((code) => code !== locale).map(
    (code) => OG_LOCALE_BY_CODE[code],
  );
}

/**
 * Product app UI matches the marketing catalog (11 locales).
 * use this to show continuity notes when the cookie won't map 1:1 into the app.
 */
export function isCaptainAppUiLocale(locale: MarketingLocale): boolean {
  return (
    locale === "en" ||
    locale === "de" ||
    locale === "es" ||
    locale === "fr" ||
    locale === "it" ||
    locale === "pt" ||
    locale === "nl" ||
    locale === "da" ||
    locale === "pl" ||
    locale === "el" ||
    locale === "ru"
  );
}

/** Locales that ship a full Help FAQ body (not just chrome). */
export type MarketingHelpFaqLocale =
  | "en"
  | "de"
  | "es"
  | "el"
  | "fr"
  | "it"
  | "pt"
  | "nl"
  | "da"
  | "pl"
  | "ru";

/**
 * Help FAQ JSON exists for product locales. Other UI locales fall back to EN.
 */
export function resolveMarketingHelpFaqLocale(
  locale: MarketingLocale,
): MarketingHelpFaqLocale {
  if (
    locale === "de" ||
    locale === "es" ||
    locale === "el" ||
    locale === "fr" ||
    locale === "it" ||
    locale === "pt" ||
    locale === "nl" ||
    locale === "da" ||
    locale === "pl" ||
    locale === "ru"
  ) {
    return locale;
  }
  return "en";
}

/** Long-form privacy / terms / imprint bodies. Every catalog locale has its own text. */
export type MarketingLegalBodyLocale = MarketingLocale;

/** Long-form legal body follows the UI locale. */
export function resolveMarketingLegalBodyLocale(
  locale: MarketingLocale,
): MarketingLegalBodyLocale {
  return locale;
}

/** Shared with product (`lib/i18n/locale-preference-shared`) for continuity. */
export const MARKETING_LOCALE_COOKIE = "captain-locale-preference";

/** Deep-link query for app → www language handoff (parity with `theme=`). */
export const CAPTAIN_LOCALE_QUERY_PARAM = "locale";

/** Request header set by the marketing proxy from the locale path. */
export const CAPTAIN_LOCALE_REQUEST_HEADER = "x-captain-locale";

export const CAPTAIN_LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Parent domain so www ↔ app share language (same as theme). */
export const CAPTAIN_LOCALE_PARENT_DOMAIN = "westara.io";

/** Accept bare codes or BCP 47 tags (`es-ES` → `es`). */
export function parseMarketingLocale(
  value: string | null | undefined,
): MarketingLocale | null {
  if (!value) return null;
  const primary = value.trim().toLowerCase().split(/[-_]/)[0];
  if (!primary || !MARKETING_LOCALE_CODE_SET.has(primary)) return null;
  return primary as MarketingLocale;
}

/**
 * Host-only and Domain cookies can both be named `captain-locale-preference`.
 * Browsers often send the host-only value first. The last valid value wins.
 */
export function lastValidLocaleCookieValue(
  values: readonly (string | null | undefined)[],
): string | undefined {
  for (let i = values.length - 1; i >= 0; i--) {
    const value = values[i];
    if (parseMarketingLocale(value)) return value ?? undefined;
  }
  return undefined;
}

/**
 * Parent-domain cookie so www.westara.io and app.westara.io share preference.
 * Host-only on localhost / preview.
 */
export function resolveLocaleCookieDomain(
  hostname: string | null | undefined,
): string | undefined {
  const host = hostname?.trim().toLowerCase().replace(/\.$/, "") ?? "";
  if (!host) return undefined;
  if (host === CAPTAIN_LOCALE_PARENT_DOMAIN) {
    return `.${CAPTAIN_LOCALE_PARENT_DOMAIN}`;
  }
  if (host.endsWith(`.${CAPTAIN_LOCALE_PARENT_DOMAIN}`)) {
    return `.${CAPTAIN_LOCALE_PARENT_DOMAIN}`;
  }
  return undefined;
}

export type LocaleCookieWriteOptions = {
  hostname?: string | null;
  secure?: boolean;
  maxAge?: number;
};

function resolveLocaleWriteSecure(options: LocaleCookieWriteOptions): boolean {
  if (options.secure != null) return options.secure;
  const hostname = options.hostname;
  if (typeof hostname === "string") {
    if (hostname.includes("localhost") || hostname === "127.0.0.1") {
      return false;
    }
  }
  return resolveLocaleCookieDomain(options.hostname) != null;
}

export function buildLocalePreferenceHostOnlyClearCookieString(options?: {
  secure?: boolean;
}): string {
  let cookie = `${MARKETING_LOCALE_COOKIE}=; path=/; max-age=0; samesite=lax`;
  if (options?.secure) cookie += "; secure";
  return cookie;
}

export function buildLocalePreferenceCookieString(
  locale: MarketingLocale,
  options: LocaleCookieWriteOptions = {},
): string {
  const maxAge = options.maxAge ?? CAPTAIN_LOCALE_COOKIE_MAX_AGE;
  const domain = resolveLocaleCookieDomain(options.hostname);
  const secure = resolveLocaleWriteSecure(options);
  let cookie = `${MARKETING_LOCALE_COOKIE}=${encodeURIComponent(locale)}; path=/; max-age=${maxAge}; samesite=lax`;
  if (domain) cookie += `; domain=${domain}`;
  if (secure) cookie += "; secure";
  return cookie;
}

export function buildLocalePreferenceCookieWriteStrings(
  locale: MarketingLocale,
  options: LocaleCookieWriteOptions = {},
): string[] {
  const secure = resolveLocaleWriteSecure(options);
  const writes = [
    buildLocalePreferenceHostOnlyClearCookieString({ secure: false }),
  ];
  if (secure) {
    writes.push(
      buildLocalePreferenceHostOnlyClearCookieString({ secure: true }),
    );
  }
  writes.push(buildLocalePreferenceCookieString(locale, options));
  return writes;
}

export function appendLocalePreferenceSetCookieHeaders(
  headers: { append(name: string, value: string): void },
  locale: MarketingLocale,
  options: LocaleCookieWriteOptions = {},
): void {
  for (const line of buildLocalePreferenceCookieWriteStrings(locale, options)) {
    headers.append("set-cookie", line);
  }
}

/** Append `locale=` to any absolute or relative URL (pure). */
export function withLocaleQueryParam(
  href: string,
  locale: MarketingLocale | string | null | undefined,
): string {
  const parsed = parseMarketingLocale(locale);
  if (!parsed || !href) return href;
  try {
    const base = href.startsWith("http") ? undefined : "http://local.invalid";
    const url = base ? new URL(href, base) : new URL(href);
    if (
      !parseMarketingLocale(url.searchParams.get(CAPTAIN_LOCALE_QUERY_PARAM))
    ) {
      url.searchParams.set(CAPTAIN_LOCALE_QUERY_PARAM, parsed);
    }
    if (base) {
      return `${url.pathname}${url.search}${url.hash}`;
    }
    return url.toString();
  } catch {
    return href;
  }
}

/**
 * Best match from an Accept-Language header (q-aware, first supported wins).
 */
export function pickMarketingLocaleFromAcceptLanguage(
  acceptLanguage: string | null | undefined,
): MarketingLocale | null {
  if (!acceptLanguage?.trim()) return null;
  const parts = acceptLanguage
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      let q = 1;
      for (const param of params) {
        const match = param.trim().match(/^q=([0-9.]+)$/i);
        if (match) q = Number(match[1]) || 0;
      }
      return { tag: tag?.trim() ?? "", q };
    })
    .filter((part) => part.tag.length > 0)
    .sort((a, b) => b.q - a.q);

  for (const { tag } of parts) {
    const parsed = parseMarketingLocale(tag);
    if (parsed) return parsed;
  }
  return null;
}

/**
 * First supported tag from `navigator.languages` (preference order).
 * In-app browsers sometimes send `Accept-Language: en` while this list is the phone language.
 */
export function pickMarketingLocaleFromLanguageTags(
  languages: readonly string[] | null | undefined,
): MarketingLocale | null {
  if (!languages) return null;
  for (const language of languages) {
    const parsed = parseMarketingLocale(language);
    if (parsed) return parsed;
  }
  return null;
}

/**
 * Blocking pre-paint script. An explicit locale cookie wins.
 * When the painted `lang` disagrees with `navigator.languages`, write the
 * parent-domain cookie and reload once. One sessionStorage guard stops a loop
 * if the cookie cannot be stored.
 */
export function buildLocaleBootstrapScriptSource(): string {
  const codes = MARKETING_LOCALES.join("|");
  return `(function(){try{var re=/(?:^|; )\\s*${MARKETING_LOCALE_COOKIE}=([^;]*)/gi;var m,last=null;while((m=re.exec(document.cookie))){try{var v=decodeURIComponent(m[1].trim()).toLowerCase().split(/[-_]/)[0];if(/^(${codes})$/.test(v))last=v}catch(e){}}if(last)return;var list=(navigator.languages&&navigator.languages.length)?navigator.languages:[navigator.language||""];var picked=null;for(var i=0;i<list.length;i++){var tag=String(list[i]||"").toLowerCase().split(/[-_]/)[0];if(/^(${codes})$/.test(tag)){picked=tag;break}}if(!picked)return;var current=(document.documentElement.lang||"").toLowerCase().split(/[-_]/)[0];if(picked===current)return;try{if(sessionStorage.getItem("captain-locale-boot")==="1")return;sessionStorage.setItem("captain-locale-boot","1")}catch(e){return}var host=location.hostname;var secure=location.protocol==="https:";document.cookie="${MARKETING_LOCALE_COOKIE}=; path=/; max-age=0; samesite=lax";if(secure)document.cookie="${MARKETING_LOCALE_COOKIE}=; path=/; max-age=0; samesite=lax; secure";var domain=(host==="westara.io"||/\\.westara\\.io$/.test(host))?"; domain=.westara.io":"";var sec=(secure||domain)?"; secure":"";document.cookie="${MARKETING_LOCALE_COOKIE}="+encodeURIComponent(picked)+"; path=/; max-age=31536000; samesite=lax"+domain+sec;location.replace(location.href)}catch(e){}})();`;
}

/**
 * Resolve UI locale for marketing.
 * Priority: query/header handoff → cookie → Accept-Language → default.
 */
export function resolveMarketingLocale(
  cookieValue: string | null | undefined,
  acceptLanguage?: string | null,
  queryOrHeader?: string | null,
): MarketingLocale {
  const fromHandoff = parseMarketingLocale(queryOrHeader);
  if (fromHandoff) return fromHandoff;
  const fromCookie = parseMarketingLocale(cookieValue);
  if (fromCookie) return fromCookie;
  return (
    pickMarketingLocaleFromAcceptLanguage(acceptLanguage) ??
    DEFAULT_MARKETING_LOCALE
  );
}
