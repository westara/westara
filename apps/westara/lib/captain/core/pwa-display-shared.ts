/**
 * Installed PWA (standalone display) vs in-browser tab.
 * Marketing cutover must not run in the installed app — signed-out captains
 * stay on product `/login`. Browser tabs still open www.
 */

export const CAPTAIN_PWA_DISPLAY_COOKIE = "captain-pwa-display";
export const CAPTAIN_PWA_DISPLAY_VALUE = "standalone";

/** Manifest + sign-out query so the first request is marked before a client hint exists. */
export const CAPTAIN_PWA_SOURCE_QUERY_PARAM = "source";
export const CAPTAIN_PWA_SOURCE_QUERY_VALUE = "pwa";

/** Proxy → RSC handoff so pages see `?source=pwa` without each caller threading it. */
export const CAPTAIN_PWA_SOURCE_REQUEST_HEADER = "x-captain-pwa-source";

export const CAPTAIN_SIGNOUT_CALLBACK_PATH = "/login";

/** Same-origin landings after sign-out (default login, or invite join). */
const CAPTAIN_SIGNOUT_ALLOWED_PATHS = new Set([
  "/login",
  "/sign-up",
  "/invite",
]);

/** Public product paths that cutover to www in a browser — stay on login in the PWA. */
export const CAPTAIN_PWA_SIGNED_OUT_LOGIN_PATHS = new Set([
  "/",
  "/welcome",
  "/plans",
  "/help",
]);

export function isCaptainPwaDisplayCookie(
  value: string | null | undefined,
): boolean {
  return value?.trim().toLowerCase() === CAPTAIN_PWA_DISPLAY_VALUE;
}

export function isCaptainPwaSourceQuery(
  value: string | null | undefined,
): boolean {
  return value?.trim().toLowerCase() === CAPTAIN_PWA_SOURCE_QUERY_VALUE;
}

/**
 * `Sec-CH-Display-Mode` / `Display-Mode` when the client hint is present.
 * Only installed `standalone` — not F11 fullscreen or minimal-ui webviews.
 */
export function isCaptainStandaloneDisplayModeHeader(
  value: string | null | undefined,
): boolean {
  return value?.trim().toLowerCase() === CAPTAIN_PWA_DISPLAY_VALUE;
}

export function parseSourceQueryFromCallbackUrl(
  callbackUrl: string | null | undefined,
): string | null {
  const raw = callbackUrl?.trim();
  if (!raw) return null;
  try {
    const url = raw.startsWith("http")
      ? new URL(raw)
      : new URL(raw, "https://app.invalid");
    return url.searchParams.get(CAPTAIN_PWA_SOURCE_QUERY_PARAM);
  } catch {
    return null;
  }
}

export function sourceQueryFromSearchRecord(
  params: Record<string, string | string[] | undefined> | null | undefined,
): string | null {
  if (!params) return null;
  const raw = params[CAPTAIN_PWA_SOURCE_QUERY_PARAM];
  if (Array.isArray(raw)) return raw[0] ?? null;
  return raw ?? null;
}

/** First-hop URL for e2e / deep links — `/?source=pwa`, `/welcome?source=pwa`. */
export function withCaptainPwaSourcePath(path: string): string {
  const url = new URL(path, "https://app.invalid");
  url.searchParams.set(
    CAPTAIN_PWA_SOURCE_QUERY_PARAM,
    CAPTAIN_PWA_SOURCE_QUERY_VALUE,
  );
  return `${url.pathname}${url.search}`;
}

/**
 * Installed-PWA request — `?source=pwa` (or nested callback) or
 * `Sec-CH-Display-Mode: standalone`.
 * The display cookie is not a routing signal: app-origin browser tabs share
 * that jar and must still reach www cutover.
 */
export function isCaptainStandaloneRequest(input: {
  cookie?: string | null;
  sourceQuery?: string | null;
  callbackUrl?: string | null;
  displayModeHeader?: string | null;
}): boolean {
  if (isCaptainPwaSourceQuery(input.sourceQuery)) return true;
  if (
    isCaptainPwaSourceQuery(parseSourceQueryFromCallbackUrl(input.callbackUrl))
  ) {
    return true;
  }
  return isCaptainStandaloneDisplayModeHeader(input.displayModeHeader);
}

/** Sign-out always lands on product login; PWA adds `?source=pwa` for the first hop. */
export function buildCaptainSignOutCallbackUrl(standalone: boolean): string {
  if (!standalone) return CAPTAIN_SIGNOUT_CALLBACK_PATH;
  return `${CAPTAIN_SIGNOUT_CALLBACK_PATH}?${CAPTAIN_PWA_SOURCE_QUERY_PARAM}=${CAPTAIN_PWA_SOURCE_QUERY_VALUE}`;
}

/**
 * Sign-out redirect. Default `/login` (PWA adds `source=pwa`).
 * Invite switch-account passes `/invite?token=` so the person lands on the
 * invite again, signed out. `/login` and `/sign-up` may carry the address.
 */
export function resolveSignOutCallbackUrl(
  requested: string | undefined,
  standalone: boolean,
): string {
  const fallback = buildCaptainSignOutCallbackUrl(standalone);
  const raw = requested?.trim();
  if (!raw?.startsWith("/") || raw.startsWith("//")) return fallback;
  const pathOnly = raw.split("?")[0]?.split("#")[0] ?? raw;
  if (!CAPTAIN_SIGNOUT_ALLOWED_PATHS.has(pathOnly)) return fallback;
  return standalone ? withCaptainPwaSourcePath(raw) : raw;
}

/** Login URL that keeps the PWA mark, optionally with a return path. */
export function buildCaptainPwaLoginHref(callbackUrl?: string | null): string {
  const login = buildCaptainSignOutCallbackUrl(true);
  const callback = callbackUrl?.trim();
  if (!callback) return login;
  const url = new URL(login, "https://app.invalid");
  url.searchParams.set("callbackUrl", callback);
  return `${url.pathname}${url.search}`;
}

/** Brand lockup on auth chrome: stay in-app when installed, else product/marketing home. */
export function captainAuthBrandHomeHref(standalone: boolean): string {
  return standalone ? buildCaptainSignOutCallbackUrl(true) : "/welcome";
}

/**
 * Conversion chrome (login / sign-up / verify) first paint.
 * Server `siteHomeHref` wins in a browser tab; installed display always `/login`.
 * Default without a server href is `/login` so SSR never points at /welcome.
 */
export function resolveAuthConversionBrandHref(input: {
  standalone: boolean;
  siteHomeHref?: string | null;
}): string {
  if (input.standalone) return buildCaptainSignOutCallbackUrl(true);
  const serverHref = input.siteHomeHref?.trim();
  if (serverHref) return serverHref;
  return CAPTAIN_SIGNOUT_CALLBACK_PATH;
}

/** Public marketing nav in the installed PWA stays on login. */
export function captainAuthPublicNavHref(
  standalone: boolean,
  path: string,
): string {
  return standalone ? buildCaptainSignOutCallbackUrl(true) : path;
}

export function signedOutPathForStandalonePwa(path: string): string | null {
  if (!CAPTAIN_PWA_SIGNED_OUT_LOGIN_PATHS.has(path)) return null;
  return buildCaptainSignOutCallbackUrl(true);
}

export function buildPwaDisplaySetCookie(options: {
  standalone: boolean;
  secure?: boolean;
}): string {
  const suffix = options.secure ? "; secure" : "";
  if (!options.standalone) {
    return `${CAPTAIN_PWA_DISPLAY_COOKIE}=; path=/; max-age=0; samesite=lax${suffix}`;
  }
  return `${CAPTAIN_PWA_DISPLAY_COOKIE}=${CAPTAIN_PWA_DISPLAY_VALUE}; path=/; samesite=lax${suffix}`;
}

/**
 * Clear a leftover display cookie in browser tabs. Do not persist standalone
 * — that jar is shared with regular app-origin tabs and is not a cutover signal.
 * Installed display is `standalone` or iOS `navigator.standalone` only.
 */
export const CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT = `(function(){try{var n=${JSON.stringify(CAPTAIN_PWA_DISPLAY_COOKIE)};var standalone=false;try{standalone=window.matchMedia("(display-mode: standalone)").matches;}catch(e){}if(!standalone&&window.navigator&&window.navigator.standalone===true)standalone=true;if(standalone){try{if(/iPhone|iPod/.test(navigator.userAgent||""))document.documentElement.setAttribute("data-captain-ios-home-overlay","");}catch(e2){}return;}var cookie=n+"=; path=/; max-age=0; samesite=lax";if(location.protocol==="https:")cookie+="; secure";document.cookie=cookie;}catch(e){}})();`;
