import type { Page } from "@playwright/test";

import { loginAsCaptain } from "./helpers/auth";
import { gotoCaptain } from "./helpers/navigation";
import { captainShell } from "./helpers/pages";
import { expect, test } from "./test";

/**
 * Login can leave two captain shells mounted for a moment. Each shell
 * renders one feedback control; collapsed and expanded use different
 * test ids. Scope to the settled shell so strict mode sees one button.
 */
async function openFeedbackFromSidebar(page: Page) {
  const link = captainShell(page).getByTestId(
    /^sidebar-feedback-link(?:-collapsed)?$/,
  );
  await expect(link).toBeVisible({ timeout: 15_000 });
  await link.click();
}

/**
 * Feedback sheet smoke — open from sidebar, write note, send.
 * Not @critical (keeps the always-on PR net small).
 */
test.describe("feedback sheet", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("open sheet and send a note", async ({ page }) => {
    await loginAsCaptain(page);
    await gotoCaptain(page, "/bridge");

    await openFeedbackFromSidebar(page);
    const sheet = page.getByTestId("feedback-sheet");
    await expect(sheet).toBeVisible({ timeout: 15_000 });

    await expect(
      sheet.getByRole("heading", {
        name: /We love your feedback|Wir freuen uns über dein Feedback/i,
      }),
    ).toBeVisible();

    await expect(
      sheet
        .getByTestId("feedback-sentiment")
        .getByRole("button", { pressed: true }),
    ).toHaveAttribute("aria-label", /😊/);

    const helpLink = sheet.getByTestId("feedback-help-link");
    await expect(helpLink).toBeVisible();
    await expect(helpLink).toHaveAttribute("href", "/help?item=start-feedback");

    await sheet
      .getByTestId("feedback-body")
      .fill(
        "E2E feedback: the holdings table header feels slightly dense on desktop.",
      );

    await sheet.getByTestId("feedback-submit").click();

    const thanks = page.getByText(/Thank you —|Danke —/);
    await Promise.all([
      expect(sheet).toBeHidden({ timeout: 20_000 }),
      expect(thanks).toBeVisible({ timeout: 20_000 }),
    ]);
  });

  test("dirty close asks to discard", async ({ page }) => {
    await loginAsCaptain(page);
    await gotoCaptain(page, "/bridge");

    await openFeedbackFromSidebar(page);
    const sheet = page.getByTestId("feedback-sheet");
    await expect(sheet).toBeVisible({ timeout: 15_000 });

    await sheet
      .getByTestId("feedback-body")
      .fill("This draft is long enough to count as dirty for discard confirm.");
    await sheet.getByTestId("feedback-cancel").click();

    await expect(
      page
        .getByRole("alertdialog")
        .or(page.getByRole("dialog"))
        .filter({
          hasText: /Discard feedback|Feedback verwerfen/i,
        }),
    ).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("feedback-discard-confirm").click();
    await expect(sheet).toBeHidden({ timeout: 10_000 });
  });

  test("help link opens Help & Learn", async ({ page }) => {
    await loginAsCaptain(page);
    await gotoCaptain(page, "/bridge");

    await openFeedbackFromSidebar(page);
    const sheet = page.getByTestId("feedback-sheet");
    await expect(sheet).toBeVisible({ timeout: 15_000 });

    await sheet.getByTestId("feedback-help-link").click();
    await expect(page).toHaveURL(/\/help\?item=start-feedback(?:&|$)/);
    await expect(sheet).toBeHidden({ timeout: 10_000 });
    await expect(
      page.getByRole("heading", {
        name: /Help & Learn|Hilfe & Lernen/i,
      }),
    ).toBeVisible({ timeout: 15_000 });
  });
});
