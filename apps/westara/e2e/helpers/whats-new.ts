import { expect, type Page } from "@playwright/test";

/**
 * Set after this worker has seen the sheet gone, or has stored a dismiss.
 * Later navigations skip the wait. A new Playwright worker starts clear.
 */
let releaseSheetSettled = false;

/**
 * The release sheet marks the captain shell inert. Headings and the sidebar
 * then drop out of the accessibility tree. Done persists the dismiss, so the
 * next load of this user omits the sheet.
 */
export async function dismissWhatsNewIfPresent(page: Page): Promise<void> {
  if (releaseSheetSettled) return;

  const done = page.getByTestId("whats-new-done");
  const visible = await done
    .waitFor({ state: "visible", timeout: 1_500 })
    .then(() => true)
    .catch(() => false);
  if (!visible) {
    releaseSheetSettled = true;
    return;
  }

  const posted = page
    .waitForResponse(
      (res) =>
        res.url().includes("/api/whats-new/dismiss") &&
        res.request().method() === "POST",
      { timeout: 10_000 },
    )
    .catch(() => null);
  await done.click();
  await posted;
  await expect(page.getByTestId("whats-new-sheet")).toBeHidden({
    timeout: 10_000,
  });
  releaseSheetSettled = true;
}
