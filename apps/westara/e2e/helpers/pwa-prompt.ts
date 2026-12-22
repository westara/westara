import type { Page } from "@playwright/test";

import {
  PWA_INSTALL_DISMISS_KEY,
  PWA_INSTALL_MAX_DISMISSES,
  PWA_INSTALL_SHOWN_SESSION_KEY,
} from "@/lib/captain/core/pwa-install-shared";

const PWA_E2E_DISMISS_STATE = JSON.stringify({
  dismissedAt: Date.now(),
  dismissCount: PWA_INSTALL_MAX_DISMISSES,
});

/**
 * Pre-dismiss the auto PWA install card so it never covers mobile nav / sheets.
 * Same idea as cookie consent — Profile recovery (forceOpen) still works.
 */
export async function seedPwaInstallDismissed(page: Page): Promise<void> {
  await page.evaluate(
    ({ dismissKey, sessionKey, state }) => {
      try {
        window.localStorage.setItem(dismissKey, state);
        window.sessionStorage.setItem(sessionKey, "1");
      } catch {
        /* private mode */
      }
    },
    {
      dismissKey: PWA_INSTALL_DISMISS_KEY,
      sessionKey: PWA_INSTALL_SHOWN_SESSION_KEY,
      state: PWA_E2E_DISMISS_STATE,
    },
  );
}

/** Register before any navigation — applies to every page load in the context. */
export async function installPwaPromptDismissInitScript(
  page: Page,
): Promise<void> {
  await page.addInitScript(
    ({ dismissKey, sessionKey, state }) => {
      try {
        window.localStorage.setItem(dismissKey, state);
        window.sessionStorage.setItem(sessionKey, "1");
      } catch {
        /* ignore */
      }
    },
    {
      dismissKey: PWA_INSTALL_DISMISS_KEY,
      sessionKey: PWA_INSTALL_SHOWN_SESSION_KEY,
      state: PWA_E2E_DISMISS_STATE,
    },
  );
}

/**
 * If the auto-prompt still rendered (stale storage / race), dismiss it.
 * Safe no-op when already hidden.
 */
export async function dismissPwaInstallIfVisible(page: Page): Promise<void> {
  const dismiss = page.getByRole("button", {
    name: /Dismiss install prompt|Installationshinweis schließen/i,
  });
  if (!(await dismiss.isVisible().catch(() => false))) return;
  await dismiss.click({ force: true }).catch(() => undefined);
  await seedPwaInstallDismissed(page);
}
