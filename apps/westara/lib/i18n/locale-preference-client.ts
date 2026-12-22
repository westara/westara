"use client";

import {
  buildLocalePreferenceCookieWriteStrings,
  buildLocalePreferenceHostOnlyClearCookieString,
  type MarketingLocale,
  parseMarketingLocale,
  resolveLocaleCookieDomain,
} from "@captain/marketing-shared";

import {
  type AppRequestLocale,
  normalizeAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import {
  CAPTAIN_LOCALE_COOKIE,
  CAPTAIN_LOCALE_STORAGE_KEY,
  readCaptainLocaleCookie,
} from "@/lib/i18n/locale-preference-shared";
import { productLocaleAfterAuth } from "@/lib/i18n/promote-funnel-locale-shared";

/** Clears persisted locale from localStorage and cookie. */
export function clearCaptainLocalePreference(): void {
  try {
    localStorage.removeItem(CAPTAIN_LOCALE_STORAGE_KEY);
  } catch {
    /* private mode */
  }

  try {
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : null;
    const secure =
      typeof window !== "undefined"
        ? window.location.protocol === "https:"
        : false;
    // biome-ignore lint/suspicious/noDocumentCookie: expire host-only + Secure variants
    document.cookie = buildLocalePreferenceHostOnlyClearCookieString({
      secure: false,
    });
    // biome-ignore lint/suspicious/noDocumentCookie: expire Secure host-only if present
    document.cookie = buildLocalePreferenceHostOnlyClearCookieString({
      secure: true,
    });
    const domain = resolveLocaleCookieDomain(hostname);
    if (domain) {
      let clear = `${CAPTAIN_LOCALE_COOKIE}=; path=/; max-age=0; samesite=lax; domain=${domain}`;
      if (secure) clear += "; secure";
      // biome-ignore lint/suspicious/noDocumentCookie: expire parent-domain cookie
      document.cookie = clear;
    }
  } catch {
    /* SSR guard */
  }
}

/**
 * Persists locale to localStorage + cookie for the next document load.
 * Accepts full marketing catalog so auth funnel language survives across www → app.
 * On westara.io hosts, sets Domain=.westara.io so app ↔ www share language.
 */
export function persistCaptainLocalePreference(
  locale: AppRequestLocale | CaptainLocale,
): void {
  try {
    localStorage.setItem(CAPTAIN_LOCALE_STORAGE_KEY, locale);
  } catch {
    /* private mode */
  }

  try {
    const parsed = parseMarketingLocale(locale) ?? (locale as MarketingLocale);
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : null;
    for (const line of buildLocalePreferenceCookieWriteStrings(parsed, {
      hostname,
      secure:
        typeof window !== "undefined"
          ? window.location.protocol === "https:"
          : undefined,
    })) {
      // biome-ignore lint/suspicious/noDocumentCookie: sync preference for SSR html lang on next load
      document.cookie = line;
    }
    document.documentElement.lang = locale;
    document.documentElement.dataset.captainLocale = locale;
  } catch {
    /* SSR guard */
  }
}

export function readCaptainLocalePreferenceFromDom(): CaptainLocale | null {
  if (typeof document === "undefined") return null;
  return readCaptainLocaleCookie(
    document.documentElement.dataset.captainLocale,
  );
}

/** Any marketing locale from the document dataset (auth funnel continuity). */
export function readAppRequestLocalePreferenceFromDom(): AppRequestLocale | null {
  if (typeof document === "undefined") return null;
  return normalizeAppRequestLocale(
    document.documentElement.dataset.captainLocale,
  );
}

/** DOM data attribute first, then localStorage — used on client boot. */
export function readCaptainLocalePreferenceClient(): CaptainLocale | null {
  const fromDom = readCaptainLocalePreferenceFromDom();
  if (fromDom) return fromDom;

  try {
    const stored = localStorage.getItem(CAPTAIN_LOCALE_STORAGE_KEY);
    return readCaptainLocaleCookie(stored ?? undefined);
  } catch {
    return null;
  }
}

export function readAppRequestLocalePreferenceClient(): AppRequestLocale | null {
  const fromDom = readAppRequestLocalePreferenceFromDom();
  if (fromDom) return fromDom;

  try {
    const stored = localStorage.getItem(CAPTAIN_LOCALE_STORAGE_KEY);
    return normalizeAppRequestLocale(stored);
  } catch {
    return null;
  }
}

/**
 * After successful auth, map leftover non-product cookies onto the product UI
 * so signed-in captain surfaces are not a hybrid of funnel html lang + English copy.
 * DE stays DE; unknown/missing cookies are left alone.
 */
export function promoteFunnelLocaleToProductUi(): void {
  const app =
    readAppRequestLocalePreferenceClient() ??
    normalizeAppRequestLocale(
      typeof document !== "undefined"
        ? document.documentElement.dataset.captainLocale
        : null,
    );
  const next = productLocaleAfterAuth(app);
  if (!next) return;
  persistCaptainLocalePreference(next);
}
