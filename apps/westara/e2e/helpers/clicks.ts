import { expect, type Locator, type Page } from "@playwright/test";

/** Recharts canvases overlap category cards on Actuals — block hit-testing in E2E. */
export async function dismissChartPointerCapture(page: Page) {
  await page.addStyleTag({
    content:
      ".recharts-wrapper, .recharts-surface, .recharts-layer { pointer-events: none !important; }",
  });
}

const TOAST_POINTER_CSS =
  "[data-sonner-toaster], [data-sonner-toast], .cn-toast { pointer-events: none !important; }";

const toastPointerInit = new WeakSet<Page>();

/**
 * Sonner toasts (esp. sticky PWA "Update available") sit above sheet footers and
 * intercept Playwright pointer events. Disable hit-testing; aria-live stays.
 * Uses addInitScript so the rule survives navigations / soft redirects.
 */
export async function dismissToastPointerCapture(page: Page) {
  if (!toastPointerInit.has(page)) {
    await page.addInitScript((css) => {
      const inject = () => {
        if (document.getElementById("e2e-toast-pointer-none")) return;
        const style = document.createElement("style");
        style.id = "e2e-toast-pointer-none";
        style.textContent = css;
        document.documentElement.appendChild(style);
      };
      inject();
      document.addEventListener("DOMContentLoaded", inject);
    }, TOAST_POINTER_CSS);
    toastPointerInit.add(page);
  }

  // Best-effort inject into the current document (survives mid-nav failures).
  await page
    .evaluate((css) => {
      if (!document.getElementById("e2e-toast-pointer-none")) {
        const style = document.createElement("style");
        style.id = "e2e-toast-pointer-none";
        style.textContent = css;
        (document.head ?? document.documentElement).appendChild(style);
      }
      for (const btn of document.querySelectorAll(
        '[data-sonner-toast] button[aria-label="Close toast"], [data-sonner-toast] [data-close-button]',
      )) {
        if (btn instanceof HTMLElement) btn.click();
      }
    }, TOAST_POINTER_CSS)
    .catch(() => undefined);
}

/** Fire `HTMLElement.click()` — skips Playwright hit-testing and pointer replay. */
export async function dispatchDomClick(locator: Locator) {
  await expect(locator).toBeVisible({ timeout: 15_000 });
  await locator.evaluate((el) => {
    if (el instanceof HTMLElement) el.click();
  });
}

/** Playwright click with DOM fallback when overlays block actionability. */
export async function clickReact(locator: Locator) {
  await expect(async () => {
    await locator.scrollIntoViewIfNeeded();
    await expect(locator).toBeEnabled({ timeout: 2_000 });
    try {
      await locator.click({ timeout: 3_000 });
    } catch {
      await locator.evaluate((el) => {
        if (el instanceof HTMLElement) el.click();
      });
    }
  }).toPass({ timeout: 15_000 });
}

/** Portal dialogs (AlertDialog) — avoid scroll retries when the page soft-navigates. */
export async function clickDialogAction(locator: Locator) {
  await expect(locator).toBeVisible({ timeout: 15_000 });
  await expect(locator).toBeEnabled({ timeout: 15_000 });
  await locator.evaluate((el) => {
    if (el instanceof HTMLElement) el.click();
  });
}

/** Poll DOM for a test id — survives Next.js soft navigations that detach locators. */
export async function waitForTestId(page: Page, testId: string) {
  await expect(async () => {
    const found = await page.evaluate(
      (id) => Boolean(document.querySelector(`[data-testid="${id}"]`)),
      testId,
    );
    expect(found).toBe(true);
  }).toPass({ timeout: 15_000 });
}

/** Click by test id without holding a stale locator across router refreshes. */
export async function clickByTestId(page: Page, testId: string) {
  await waitForTestId(page, testId);
  await page.evaluate((id) => {
    const el = document.querySelector(
      `[data-testid="${id}"]`,
    ) as HTMLElement | null;
    if (!el) throw new Error(`Missing [data-testid="${id}"]`);
    el.click();
  }, testId);
}
