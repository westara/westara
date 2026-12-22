import type { Page } from "@playwright/test";

/** Same key as product + marketing cookie consent (localStorage). */
export const E2E_COOKIE_CONSENT_KEY = "captain.marketing.cookie-consent";

/**
 * Pre-accept product cookie banner so it never intercepts clicks.
 * Call after navigation (or via addInitScript before first goto).
 */
export async function seedCookieConsentAccepted(page: Page): Promise<void> {
  await page.evaluate((key) => {
    try {
      window.localStorage.setItem(key, "essential");
    } catch {
      /* private mode */
    }
  }, E2E_COOKIE_CONSENT_KEY);
}

/** Register before any navigation — applies to every page load in the context. */
export async function installCookieConsentInitScript(
  page: Page,
): Promise<void> {
  await page.addInitScript((key) => {
    try {
      window.localStorage.setItem(key, "essential");
    } catch {
      /* ignore */
    }
  }, E2E_COOKIE_CONSENT_KEY);
}

/**
 * If the banner is still visible (stale storage / race), accept essential.
 * Safe no-op when already hidden.
 */
export async function dismissCookieConsentIfVisible(page: Page): Promise<void> {
  const banner = page.getByRole("dialog", { name: /cookie consent/i });
  if (!(await banner.isVisible().catch(() => false))) return;
  const accept = banner.getByRole("button").first();
  if (await accept.isVisible().catch(() => false)) {
    await accept.click({ force: true }).catch(() => undefined);
  }
  await seedCookieConsentAccepted(page);
}
