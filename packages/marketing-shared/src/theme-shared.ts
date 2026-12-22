/**
 * Canonical theme preference contract for marketing-web + product app.
 *
 * Policy (SaaS 10/10):
 * - First visit: preference = `system` (follow OS).
 * - Undetectable OS: resolve as **light** (Clean Light + calm finance default).
 * - Explicit user choice: persist `light` | `dark` | `system`.
 * - Storage keys shared; parent-domain cookie on *.westara.io so www ↔ app hand off.
 * - Deep-link query `theme=` is belt-and-suspenders when cookies are blocked.
 */

export const CAPTAIN_THEME_STORAGE_KEY = "captain-theme";
export const CAPTAIN_THEME_COOKIE = "captain-theme-preference";
export const CAPTAIN_THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
/** Query param on product deep-links (login / sign-up / …). */
export const CAPTAIN_THEME_QUERY_PARAM = "theme";

/** Parent domain for cross-subdomain cookie (www ↔ app). */
export const CAPTAIN_THEME_PARENT_DOMAIN = "westara.io";

/**
 * First-visit / missing preference.
 * Both marketing and product must use this — never hard-code `"dark"`.
 */
export const DEFAULT_THEME_PREFERENCE = "system" as const;

/**
 * When `prefers-color-scheme` / client hints are unavailable, resolve system → light.
 */
export const DEFAULT_PREFERS_DARK_WHEN_UNKNOWN = false;

/** @deprecated Prefer CAPTAIN_THEME_* — kept for existing marketing imports. */
export const MARKETING_THEME_STORAGE_KEY = CAPTAIN_THEME_STORAGE_KEY;
/** @deprecated Prefer CAPTAIN_THEME_COOKIE */
export const MARKETING_THEME_COOKIE = CAPTAIN_THEME_COOKIE;
/** @deprecated Prefer CAPTAIN_THEME_COOKIE_MAX_AGE */
export const MARKETING_THEME_COOKIE_MAX_AGE = CAPTAIN_THEME_COOKIE_MAX_AGE;

export const CAPTAIN_THEME_PREFERENCES = ["dark", "light", "system"] as const;

/** @deprecated Prefer CAPTAIN_THEME_PREFERENCES */
export const MARKETING_THEME_PREFERENCES = CAPTAIN_THEME_PREFERENCES;

export type CaptainThemePreference = (typeof CAPTAIN_THEME_PREFERENCES)[number];

export type MarketingThemePreference = CaptainThemePreference;

export type CaptainResolvedTheme = "dark" | "light";
export type MarketingResolvedTheme = CaptainResolvedTheme;

/**
 * Host-only and Domain cookies can both be named `captain-theme-preference`.
 * The last valid value wins so a stale host-only `dark` cannot hide `system`.
 */
export function lastValidThemeCookieValue(
  values: readonly (string | null | undefined)[],
): string | undefined {
  for (let i = values.length - 1; i >= 0; i--) {
    const value = values[i];
    if (parseThemePreference(value)) return value ?? undefined;
  }
  return undefined;
}

export function parseThemePreference(
  value: string | null | undefined,
): CaptainThemePreference | null {
  const normalized = value?.trim().toLowerCase();
  if (
    normalized === "dark" ||
    normalized === "light" ||
    normalized === "system"
  ) {
    return normalized;
  }
  return null;
}

/** @deprecated Prefer parseThemePreference */
export function parseMarketingThemePreference(
  value: string | null | undefined,
): CaptainThemePreference | null {
  return parseThemePreference(value);
}

export function normalizeCaptainThemePreference(
  value: string | null | undefined,
): CaptainThemePreference | null {
  // Same allowlist as parse (trim + lowercase) for cookie/query/DOM writers.
  return parseThemePreference(value);
}

/**
 * Resolve preference → concrete light/dark class.
 * `prefersDark` should already apply DEFAULT_PREFERS_DARK_WHEN_UNKNOWN when media is unknown.
 */
export function resolveThemeClass(
  preference: CaptainThemePreference,
  prefersDark: boolean,
): CaptainResolvedTheme {
  if (preference === "system") return prefersDark ? "dark" : "light";
  return preference;
}

/** @deprecated Prefer resolveThemeClass */
export function resolveMarketingTheme(
  preference: CaptainThemePreference,
  prefersDark: boolean,
): CaptainResolvedTheme {
  return resolveThemeClass(preference, prefersDark);
}

/** Alias used by product app. */
export function resolveCaptainThemeClass(
  preference: CaptainThemePreference,
  prefersDark: boolean,
): CaptainResolvedTheme {
  return resolveThemeClass(preference, prefersDark);
}

/**
 * Icon / binary chrome: flip what is on screen (not preference cycle).
 * Always writes an explicit light|dark so one click always changes paint.
 */
export function nextBinaryThemeFromResolved(
  resolved: CaptainResolvedTheme,
): CaptainResolvedTheme {
  return resolved === "dark" ? "light" : "dark";
}

/**
 * Segmented control cycle: dark → light → system → dark.
 * Not used by header icon toggles.
 */
export function nextThemePreferenceCycle(
  current: CaptainThemePreference,
): CaptainThemePreference {
  const order = CAPTAIN_THEME_PREFERENCES;
  const index = order.indexOf(current);
  return order[(index + 1) % order.length] ?? DEFAULT_THEME_PREFERENCE;
}

/** @deprecated Prefer nextThemePreferenceCycle */
export function nextMarketingThemePreference(
  current: CaptainThemePreference,
): CaptainThemePreference {
  return nextThemePreferenceCycle(current);
}

/**
 * Sec-CH-Prefers-Color-Scheme (or equivalent).
 * Unknown → light (DEFAULT_PREFERS_DARK_WHEN_UNKNOWN = false).
 */
export function resolvePrefersDarkFromClientHint(
  clientHint: string | null | undefined,
): boolean {
  if (clientHint === "dark") return true;
  if (clientHint === "light") return false;
  return DEFAULT_PREFERS_DARK_WHEN_UNKNOWN;
}

/**
 * Parent-domain cookie so www.westara.io and app.westara.io share preference.
 * Host-only on localhost / preview / non-production hosts.
 */
export function resolveThemeCookieDomain(
  hostname: string | null | undefined,
): string | undefined {
  const host = hostname?.trim().toLowerCase().replace(/\.$/, "") ?? "";
  if (!host) return undefined;
  if (host === CAPTAIN_THEME_PARENT_DOMAIN) {
    return `.${CAPTAIN_THEME_PARENT_DOMAIN}`;
  }
  if (host.endsWith(`.${CAPTAIN_THEME_PARENT_DOMAIN}`)) {
    return `.${CAPTAIN_THEME_PARENT_DOMAIN}`;
  }
  return undefined;
}

export type ThemeCookieWriteOptions = {
  /** window.location.hostname or request host (no port). */
  hostname?: string | null;
  /** Prefer Secure on HTTPS. Default: true when domain is set or forceSecure. */
  secure?: boolean;
  maxAge?: number;
};

function resolveThemeWriteSecure(options: ThemeCookieWriteOptions): boolean {
  if (options.secure != null) return options.secure;
  const hostname = options.hostname;
  if (typeof hostname === "string") {
    if (hostname.includes("localhost") || hostname === "127.0.0.1") {
      return false;
    }
  }
  return (
    resolveThemeCookieDomain(options.hostname) != null ||
    options.secure === true
  );
}

/**
 * Expire legacy host-only theme cookie so Domain=.westara.io is not shadowed.
 * Browsers keep host-only and Domain cookies as separate entries with the same name.
 * Emit both Secure and non-Secure clears when `secure` so either historical form expires.
 */
export function buildThemePreferenceHostOnlyClearCookieString(options?: {
  secure?: boolean;
}): string {
  let cookie = `${CAPTAIN_THEME_COOKIE}=; path=/; max-age=0; samesite=lax`;
  if (options?.secure) cookie += "; secure";
  return cookie;
}

/**
 * Builds a single `document.cookie` assignment (value cookie, optional Domain).
 * SameSite=Lax so top-level navigations www → app carry the cookie.
 */
export function buildThemePreferenceCookieString(
  preference: CaptainThemePreference,
  options: ThemeCookieWriteOptions = {},
): string {
  const maxAge = options.maxAge ?? CAPTAIN_THEME_COOKIE_MAX_AGE;
  const domain = resolveThemeCookieDomain(options.hostname);
  const secure = resolveThemeWriteSecure(options);

  let cookie = `${CAPTAIN_THEME_COOKIE}=${encodeURIComponent(preference)}; path=/; max-age=${maxAge}; samesite=lax`;
  if (domain) cookie += `; domain=${domain}`;
  if (secure) cookie += "; secure";
  return cookie;
}

/**
 * Full cookie write set: host-only clears (non-Secure + Secure when needed), then value.
 * - Client: assign each via `document.cookie = …` in order.
 * - Server: **must** use `headers.append("set-cookie", …)` — Next `ResponseCookies`
 *   is a Map keyed by name only, so two `cookies.set` calls drop the clear.
 */
export function buildThemePreferenceCookieWriteStrings(
  preference: CaptainThemePreference,
  options: ThemeCookieWriteOptions = {},
): string[] {
  const secure = resolveThemeWriteSecure(options);
  const writes = [
    buildThemePreferenceHostOnlyClearCookieString({ secure: false }),
  ];
  if (secure) {
    writes.push(
      buildThemePreferenceHostOnlyClearCookieString({ secure: true }),
    );
  }
  writes.push(buildThemePreferenceCookieString(preference, options));
  return writes;
}

/** Alias for server/edge Set-Cookie header construction. */
export function buildThemePreferenceSetCookieHeaders(
  preference: CaptainThemePreference,
  options: ThemeCookieWriteOptions = {},
): string[] {
  return buildThemePreferenceCookieWriteStrings(preference, options);
}

/**
 * Append theme preference Set-Cookie lines onto a Headers / Headers-like object.
 * Bypasses Next ResponseCookies Map so host-only clear + Domain set both emit.
 */
export function appendThemePreferenceSetCookieHeaders(
  headers: { append(name: string, value: string): void },
  preference: CaptainThemePreference,
  options: ThemeCookieWriteOptions = {},
): void {
  for (const line of buildThemePreferenceSetCookieHeaders(
    preference,
    options,
  )) {
    headers.append("set-cookie", line);
  }
}

/** Merge theme onto redirect/target URL search params (no overwrite of existing theme). */
export function mergeThemeOntoSearchParams(
  params: URLSearchParams,
  theme: CaptainThemePreference | string | null | undefined,
): boolean {
  const parsed = parseThemePreference(theme);
  if (!parsed) return false;
  if (parseThemePreference(params.get(CAPTAIN_THEME_QUERY_PARAM))) return false;
  params.set(CAPTAIN_THEME_QUERY_PARAM, parsed);
  return true;
}

/** Resolve theme from query first, then cookie (proxy handoff). */
export function resolveThemeFromQueryAndCookie(
  queryValue: string | null | undefined,
  cookieValue: string | null | undefined,
): CaptainThemePreference | null {
  return parseThemePreference(queryValue) ?? parseThemePreference(cookieValue);
}

/** @deprecated Prefer buildThemePreferenceCookieWriteStrings + headers.append */
export function resolveThemeHostOnlyClearCookieSetAttributes(): {
  path: string;
  maxAge: number;
  sameSite: "lax";
} {
  return { path: "/", maxAge: 0, sameSite: "lax" };
}

export type ThemeShellSnapshot = {
  themePreference: CaptainThemePreference;
  themeClass: CaptainResolvedTheme;
};

/**
 * SSR / pure shell resolution.
 * Missing/invalid cookie → DEFAULT_THEME_PREFERENCE (`system`).
 */
export function resolveThemeShellSnapshot(args: {
  themeCookie?: string | null;
  themeQuery?: string | null;
  prefersDark: boolean;
}): ThemeShellSnapshot {
  const themePreference =
    parseThemePreference(args.themeQuery) ??
    parseThemePreference(args.themeCookie) ??
    DEFAULT_THEME_PREFERENCE;

  return {
    themePreference,
    themeClass: resolveThemeClass(themePreference, args.prefersDark),
  };
}

/**
 * Blocking pre-paint script (IIFE string for dangerouslySetInnerHTML).
 * Priority matches SSR handoff:
 *   ?theme= (one-shot, writes LS) → localStorage → cookie (last match) → dataset → system
 * Default preference is system; system without dark media → light.
 * Self-heals host-only cookie shadow when multiple theme cookies or query handoff.
 * For `system`, drop the SSR class and set `color-scheme: light dark` before
 * `matchMedia` so a dark client hint cannot poison the OS read (WebKit).
 * Flush layout (`offsetWidth`) so Safari applies that change in the same turn.
 */
export function buildThemeBootstrapScriptSource(): string {
  // Fixed keys — no user input. Cookie last-match prefers Domain over host-only when both sent.
  return `(function(){try{var k="captain-theme";var pref=null;var fromQuery=false;var multiCookie=false;try{var q=new URL(location.href).searchParams.get("theme");if(q==="dark"||q==="light"||q==="system"){pref=q;fromQuery=true}}catch(e){}if(fromQuery){try{localStorage.setItem(k,pref)}catch(e){}}if(!pref){try{var s=localStorage.getItem(k);if(s==="dark"||s==="light"||s==="system")pref=s}catch(e){}}if(!pref){var re=/(?:^|; )\\s*captain-theme-preference=([^;]*)/gi;var m;var last=null;var n=0;while((m=re.exec(document.cookie))){n++;try{var v=decodeURIComponent(m[1].trim());if(v==="dark"||v==="light"||v==="system")last=v}catch(e){}}if(n>1)multiCookie=true;pref=last}if(pref!=="dark"&&pref!=="light"&&pref!=="system"){var d=document.documentElement.dataset.captainThemePref;if(d==="dark"||d==="light"||d==="system")pref=d}if(pref!=="dark"&&pref!=="light"&&pref!=="system")pref="system";if(fromQuery||multiCookie){try{var host=location.hostname;var secure=location.protocol==="https:";document.cookie="captain-theme-preference=; path=/; max-age=0; samesite=lax";if(secure)document.cookie="captain-theme-preference=; path=/; max-age=0; samesite=lax; secure";var domain=(host==="westara.io"||/\\.westara\\.io$/.test(host))?"; domain=.westara.io":"";var sec=(secure||domain)?"; secure":"";document.cookie="captain-theme-preference="+encodeURIComponent(pref)+"; path=/; max-age=31536000; samesite=lax"+domain+sec}catch(e){}}if(pref==="system"){var probe=document.documentElement;probe.classList.remove("light","dark");probe.style.colorScheme="light dark";void probe.offsetWidth}var dark=pref==="dark"||(pref==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.remove("light","dark");r.classList.add(dark?"dark":"light");r.style.colorScheme=dark?"dark":"light";r.dataset.captainThemePref=pref}catch(e){}})();`;
}

/**
 * Pure priority used by bootstrap (and tests): query → storage → cookie → dom → default.
 */
export function resolveThemePreferenceFromSources(args: {
  queryValue?: string | null;
  localStorageValue?: string | null;
  /** Single cookie value, or full Cookie / document.cookie string. */
  cookieValue?: string | null;
  cookieHeader?: string | null;
  domPreference?: string | null;
  fallback?: CaptainThemePreference;
}): CaptainThemePreference {
  const fromCookieHeader = parseThemePreferenceFromCookieString(
    args.cookieHeader,
  );
  return (
    parseThemePreference(args.queryValue) ??
    parseThemePreference(args.localStorageValue) ??
    fromCookieHeader ??
    parseThemePreference(args.cookieValue) ??
    parseThemePreference(args.domPreference) ??
    args.fallback ??
    DEFAULT_THEME_PREFERENCE
  );
}

/** Request header set by proxy when ?theme= is present (SSR handoff). */
export const CAPTAIN_THEME_REQUEST_HEADER = "x-captain-theme";

/**
 * Cookie attributes for Set-Cookie on edge/proxy (NextResponse.cookies.set).
 * Parent domain on *.westara.io; Secure on HTTPS or parent domain.
 */
export function resolveThemeCookieSetAttributes(args: {
  hostname: string | null | undefined;
  isHttps: boolean;
}): {
  path: string;
  maxAge: number;
  sameSite: "lax";
  domain?: string;
  secure?: boolean;
} {
  const domain = resolveThemeCookieDomain(args.hostname);
  const secure = args.isHttps || Boolean(domain);
  return {
    path: "/",
    maxAge: CAPTAIN_THEME_COOKIE_MAX_AGE,
    sameSite: "lax",
    ...(domain ? { domain } : {}),
    ...(secure ? { secure: true } : {}),
  };
}

/**
 * Merge `theme=` into an existing search suffix (leading `?` optional).
 * Does not overwrite an existing valid theme query param.
 */
export function mergeThemeIntoSearch(
  search: string | null | undefined,
  theme: CaptainThemePreference | string | null | undefined,
): string {
  const parsed = parseThemePreference(theme);
  if (!parsed) {
    const value = search?.trim();
    if (!value) return "";
    return value.startsWith("?") ? value : `?${value}`;
  }

  const raw = search?.trim().replace(/^\?/, "") ?? "";
  const params = new URLSearchParams(raw);
  if (!parseThemePreference(params.get(CAPTAIN_THEME_QUERY_PARAM))) {
    params.set(CAPTAIN_THEME_QUERY_PARAM, parsed);
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : "";
}

/** Append theme query to any absolute or relative URL (pure). */
export function withThemeQueryParam(
  href: string,
  theme: CaptainThemePreference | string | null | undefined,
): string {
  const parsed = parseThemePreference(theme);
  if (!parsed || !href) return href;
  try {
    const base = href.startsWith("http") ? undefined : "http://local.invalid";
    const url = base ? new URL(href, base) : new URL(href);
    if (
      !parseThemePreference(url.searchParams.get(CAPTAIN_THEME_QUERY_PARAM))
    ) {
      url.searchParams.set(CAPTAIN_THEME_QUERY_PARAM, parsed);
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
 * Post-hydration client theme state (product context).
 *
 * - Explicit light|dark: trust stored preference (recompute class). DOM may be a
 *   FOUC/stale bootstrap leftover and must not override an explicit choice.
 * - system: prefer live bootstrap DOM class (already applied matchMedia) so React
 *   does not flip paint after SSR without client hints.
 */
export function resolveCaptainInitialClientThemeState(args: {
  storedPreference?: CaptainThemePreference | null;
  initialSnapshot: {
    preference: CaptainThemePreference;
    resolvedTheme: CaptainResolvedTheme;
  };
  domResolvedTheme?: CaptainResolvedTheme | null;
  prefersDark: boolean;
}): {
  preference: CaptainThemePreference;
  resolvedTheme: CaptainResolvedTheme;
} {
  const preference = args.storedPreference ?? args.initialSnapshot.preference;

  if (preference === "system") {
    const resolvedTheme =
      args.domResolvedTheme ?? resolveThemeClass(preference, args.prefersDark);
    return { preference, resolvedTheme };
  }

  return {
    preference,
    resolvedTheme: resolveThemeClass(preference, args.prefersDark),
  };
}

/**
 * Parse theme preference from a Cookie header / document.cookie string.
 * When multiple same-name cookies exist (host-only + Domain), prefer the **last**
 * valid value — browsers often list host-only first; last is more often Domain.
 */
export function parseThemePreferenceFromCookieString(
  cookieString: string | null | undefined,
): CaptainThemePreference | null {
  if (!cookieString) return null;
  const matches = cookieString.matchAll(
    /(?:^|; )\s*captain-theme-preference=([^;]*)/gi,
  );
  let last: CaptainThemePreference | null = null;
  for (const match of matches) {
    try {
      const raw = match[1] ? decodeURIComponent(match[1].trim()) : "";
      const parsed = parseThemePreference(raw);
      if (parsed) last = parsed;
    } catch {
      /* ignore malformed encoding */
    }
  }
  return last;
}
