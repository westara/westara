import {
  buildThemeBootstrapScriptSource,
  CAPTAIN_THEME_STORAGE_KEY,
  type CaptainThemePreference,
  DEFAULT_THEME_PREFERENCE,
  resolveCaptainThemeClass,
  resolveThemePreferenceFromSources,
} from "@/lib/captain/theme/theme-preference-shared";

/** Resolves theme preference using the same priority as the blocking boot script. */
export function resolveCaptainThemePreferenceFromSources(args: {
  queryValue?: string | null;
  localStorageValue?: string | null;
  cookieValue?: string | null;
  domPreference?: string | null;
  fallback?: CaptainThemePreference;
  prefersDark: boolean;
}): {
  preference: CaptainThemePreference;
  resolvedTheme: "dark" | "light";
} {
  const preference = resolveThemePreferenceFromSources({
    queryValue: args.queryValue,
    localStorageValue: args.localStorageValue,
    cookieValue: args.cookieValue,
    domPreference: args.domPreference,
    fallback: args.fallback ?? DEFAULT_THEME_PREFERENCE,
  });

  return {
    preference,
    resolvedTheme: resolveCaptainThemeClass(preference, args.prefersDark),
  };
}

/**
 * Synchronous pre-hydration script — applies resolved light/dark on <html>
 * before React hydrates so Tailwind `dark:` tokens and CSS vars stay aligned.
 * Priority: ?theme= → localStorage → cookie → dataset → system.
 */
export const CAPTAIN_THEME_BOOTSTRAP_SCRIPT = buildThemeBootstrapScriptSource();

export { CAPTAIN_THEME_STORAGE_KEY };
