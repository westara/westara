"use client";

import {
  buildThemePreferenceCookieWriteStrings,
  CAPTAIN_THEME_STORAGE_KEY,
  type CaptainThemePreference,
  normalizeCaptainThemePreference,
} from "@/lib/captain/theme/theme-preference-shared";

/** Persists theme preference to localStorage + parent-domain cookie for next load. */
export function persistCaptainThemePreference(
  theme: CaptainThemePreference,
): void {
  try {
    localStorage.setItem(CAPTAIN_THEME_STORAGE_KEY, theme);
  } catch {
    /* private mode */
  }

  try {
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : undefined;
    const secure =
      typeof window !== "undefined"
        ? window.location.protocol === "https:"
        : false;
    for (const cookie of buildThemePreferenceCookieWriteStrings(theme, {
      hostname,
      secure,
    })) {
      // biome-ignore lint/suspicious/noDocumentCookie: sync preference for SSR + www ↔ app
      document.cookie = cookie;
    }
    document.documentElement.dataset.captainThemePref = theme;
  } catch {
    /* SSR guard */
  }
}

export function readCaptainThemePreferenceFromDom(): CaptainThemePreference | null {
  if (typeof document === "undefined") return null;
  return normalizeCaptainThemePreference(
    document.documentElement.dataset.captainThemePref,
  );
}

/**
 * Client preference read — same priority as bootstrap after query handoff:
 * localStorage → data-captain-theme-pref → null (caller applies DEFAULT_THEME_PREFERENCE).
 */
export function readCaptainThemePreferenceClient(): CaptainThemePreference | null {
  try {
    const fromStorage = normalizeCaptainThemePreference(
      localStorage.getItem(CAPTAIN_THEME_STORAGE_KEY),
    );
    if (fromStorage) return fromStorage;
  } catch {
    /* private mode */
  }

  return readCaptainThemePreferenceFromDom();
}
