/**
 * Product cookie consent for optional Vercel Analytics / Speed Insights (TDDDG).
 * Shares storage key with marketing-web so dual-origin local choices stay independent
 * (localStorage is origin-scoped); same key shape for ops familiarity.
 */
import {
  MARKETING_COOKIE_CONSENT_KEY,
  type MarketingCookieConsentValue,
  parseMarketingCookieConsent,
} from "@captain/marketing-shared";

export const PRODUCT_COOKIE_CONSENT_CHANGE_EVENT =
  "captain:product-cookie-consent-change";

/** On <html>: set pre-paint when a valid choice is stored; CSS hides the banner. */
export const CAPTAIN_CONSENT_STORED_ATTR = "data-captain-consent";

export function readProductCookieConsent(): MarketingCookieConsentValue | null {
  if (typeof window === "undefined") return null;
  try {
    return parseMarketingCookieConsent(
      window.localStorage.getItem(MARKETING_COOKIE_CONSENT_KEY),
    );
  } catch {
    return null;
  }
}

export function writeProductCookieConsent(
  value: MarketingCookieConsentValue,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MARKETING_COOKIE_CONSENT_KEY, value);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(
    new CustomEvent(PRODUCT_COOKIE_CONSENT_CHANGE_EVENT, { detail: value }),
  );
}

export function resetProductCookieConsent(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(MARKETING_COOKIE_CONSENT_KEY);
  } catch {
    /* ignore */
  }
  document.documentElement.removeAttribute(CAPTAIN_CONSENT_STORED_ATTR);
  window.dispatchEvent(
    new CustomEvent(PRODUCT_COOKIE_CONSENT_CHANGE_EVENT, { detail: null }),
  );
}
