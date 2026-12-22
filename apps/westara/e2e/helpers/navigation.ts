import { expect, type Page } from "@playwright/test";

import { dismissToastPointerCapture } from "./clicks";
import {
  dismissCookieConsentIfVisible,
  installCookieConsentInitScript,
} from "./cookie-consent";
import { isBridgeHomePathname } from "./pages";
import {
  dismissPwaInstallIfVisible,
  installPwaPromptDismissInitScript,
} from "./pwa-prompt";
import { dismissWhatsNewIfPresent } from "./whats-new";

function pathnameMatchesExpected(actual: string, expected: string): boolean {
  if (actual === expected) return true;
  return expected === "/bridge" && isBridgeHomePathname(actual);
}

function queryParamsMatch(url: URL, expected: URLSearchParams): boolean {
  for (const [key, value] of expected.entries()) {
    if (url.searchParams.get(key) !== value) return false;
  }
  return true;
}

const cookieConsentInit = new WeakSet<Page>();
const pwaPromptInit = new WeakSet<Page>();

async function ensureCookieConsentSeeded(page: Page): Promise<void> {
  if (!cookieConsentInit.has(page)) {
    await installCookieConsentInitScript(page);
    cookieConsentInit.add(page);
  }
}

async function ensurePwaPromptDismissed(page: Page): Promise<void> {
  if (!pwaPromptInit.has(page)) {
    await installPwaPromptDismissInitScript(page);
    pwaPromptInit.add(page);
  }
}

/** Chromium net errors that are safe to retry (Next restart / gzip-leak death). */
export function isRetryablePlaywrightGotoError(message: string): boolean {
  return (
    message.includes("ERR_ABORTED") ||
    message.includes("ERR_CONNECTION_REFUSED") ||
    message.includes("ERR_CONNECTION_RESET") ||
    message.includes("ERR_CONNECTION_CLOSED") ||
    message.includes("ERR_EMPTY_RESPONSE") ||
    message.includes("ECONNREFUSED")
  );
}

/** Next.js client navigations sometimes abort full page loads — retry and verify URL. */
export async function gotoCaptain(
  page: Page,
  path: string,
  options?: {
    waitUntil?: "domcontentloaded" | "load";
    /**
     * The product may leave `path` (a tarif gate redirects). Skip the
     * exact-path check; the caller asserts the settled URL.
     */
    allowRedirect?: boolean;
    /**
     * One-shot deep links replace their own search after they open
     * (`/log?create=1`). Do not require those params to still be present.
     */
    searchMayBeConsumed?: boolean;
  },
) {
  await ensureCookieConsentSeeded(page);
  await ensurePwaPromptDismissed(page);
  const waitUntil = options?.waitUntil ?? "domcontentloaded";

  // `path` may include search and/or hash (`/help#topic`). Compare
  // pathname/search only — `URL.pathname` never includes the fragment.
  const target = new URL(path, "http://e2e.local");
  const expectedPath = target.pathname;
  const expectedParams = target.search
    ? new URLSearchParams(target.search)
    : null;

  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await page.goto(path, { waitUntil, timeout: 30_000 });
      break;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("ERR_ABORTED")) {
        const current = new URL(page.url());
        const paramsSettled =
          !expectedParams ||
          options?.searchMayBeConsumed === true ||
          queryParamsMatch(current, expectedParams);
        const onExpected =
          pathnameMatchesExpected(current.pathname, expectedPath) &&
          paramsSettled;
        // about:blank is not a finished redirect — keep retrying.
        const redirected =
          options?.allowRedirect === true && page.url().startsWith("http");
        if (onExpected || redirected) {
          break;
        }
      }
      if (
        !isRetryablePlaywrightGotoError(message) ||
        attempt === maxAttempts - 1
      ) {
        throw error;
      }
      const delayMs = message.includes("ERR_ABORTED")
        ? 400
        : 1_000 * (attempt + 1);
      await page.waitForTimeout(delayMs);
    }
  }

  await page.waitForLoadState("domcontentloaded");
  await dismissCookieConsentIfVisible(page);
  await dismissPwaInstallIfVisible(page);
  await dismissWhatsNewIfPresent(page);
  await dismissToastPointerCapture(page);

  if (options?.allowRedirect) return;

  const current = new URL(page.url());
  if (expectedPath === "/bridge") {
    expect(isBridgeHomePathname(current.pathname)).toBe(true);
  } else {
    expect(current.pathname).toBe(expectedPath);
  }
  if (expectedParams && !options?.searchMayBeConsumed) {
    await expect(async () => {
      const settled = new URL(page.url());
      expect(queryParamsMatch(settled, expectedParams)).toBe(true);
    }).toPass({ timeout: 15_000 });
  }
}
