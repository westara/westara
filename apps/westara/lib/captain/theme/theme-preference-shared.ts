/**
 * Client + server theme preference — re-exports canonical contract from
 * @captain/marketing-shared so www ↔ app never drift on defaults/keys.
 */

export {
  appendThemePreferenceSetCookieHeaders,
  buildThemeBootstrapScriptSource,
  buildThemePreferenceCookieString,
  buildThemePreferenceCookieWriteStrings,
  buildThemePreferenceHostOnlyClearCookieString,
  buildThemePreferenceSetCookieHeaders,
  CAPTAIN_THEME_COOKIE,
  CAPTAIN_THEME_COOKIE_MAX_AGE,
  CAPTAIN_THEME_QUERY_PARAM,
  CAPTAIN_THEME_REQUEST_HEADER,
  CAPTAIN_THEME_STORAGE_KEY,
  type CaptainResolvedTheme,
  type CaptainThemePreference,
  DEFAULT_PREFERS_DARK_WHEN_UNKNOWN,
  DEFAULT_THEME_PREFERENCE,
  lastValidThemeCookieValue,
  mergeThemeIntoSearch,
  mergeThemeOntoSearchParams,
  nextBinaryThemeFromResolved,
  normalizeCaptainThemePreference,
  parseThemePreference,
  parseThemePreferenceFromCookieString,
  resolveCaptainInitialClientThemeState,
  resolveCaptainThemeClass,
  resolvePrefersDarkFromClientHint,
  resolveThemeClass,
  resolveThemeCookieDomain,
  resolveThemeCookieSetAttributes,
  resolveThemeFromQueryAndCookie,
  resolveThemeHostOnlyClearCookieSetAttributes,
  resolveThemePreferenceFromSources,
  resolveThemeShellSnapshot,
  withThemeQueryParam,
} from "@captain/marketing-shared";

export type CaptainThemeState = {
  preference: import("@captain/marketing-shared").CaptainThemePreference;
  resolvedTheme: import("@captain/marketing-shared").CaptainResolvedTheme;
};
