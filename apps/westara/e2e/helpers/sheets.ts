import { expect, type Locator, type Page } from "@playwright/test";

/** Topmost captain sheet popup (Base UI dialog + `data-slot="sheet-content"`). */
export function captainSheet(page: Page): Locator {
  return page.locator('[data-slot="sheet-content"]').last();
}

/** @deprecated Prefer `captainSheet` — same node also exposes `role="dialog"`. */
export function captainDialog(page: Page): Locator {
  return page.locator('[data-slot="sheet-content"]').last();
}

export async function expectOpenCaptainSheet(page: Page): Promise<Locator> {
  const sheet = captainSheet(page);
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  return sheet;
}

export async function clickSheetButton(
  sheet: Locator,
  name: string | RegExp,
): Promise<void> {
  await expect(async () => {
    const button = sheet.getByRole("button", { name }).first();
    await expect(button).toBeVisible({ timeout: 3_000 });
    await expect(button).toBeEnabled({ timeout: 3_000 });
    try {
      await button.click({ timeout: 5_000 });
    } catch {
      // Sonner toasts (PWA update / success) sit at the top and may intercept
      // Playwright actionability; DOM click still submits the sheet form.
      await button.evaluate((el) => {
        if (el instanceof HTMLElement) el.click();
      });
    }
  }).toPass({ timeout: 15_000 });
}
