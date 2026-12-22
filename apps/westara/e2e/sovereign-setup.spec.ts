import {
  deleteUserByEmailForE2e,
  E2E_DEPLOYMENT_PASSWORD,
  fetchSetupStatus,
} from "./helpers/deployment";
import { BRIDGE_PAGE_HEADING, isBridgeHomePathname } from "./helpers/pages";
import { expect, test } from "./test";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("@sovereign setup", () => {
  test("/setup redirects when first-boot is not required", {
    tag: "@sovereign",
  }, async ({ page }) => {
    const status = await fetchSetupStatus(page.request);
    test.skip(status.needsSetup, "Instance still needs first-boot setup");

    await page.goto("/setup");
    await page.waitForURL("**/login");
    await expect(page.locator("#signin-email")).toBeVisible();
  });

  test("sovereign first-boot completes when database has zero users", {
    tag: "@sovereign",
  }, async ({ page }) => {
    const status = await fetchSetupStatus(page.request);
    test.skip(
      status.mode !== "sovereign",
      "Requires DEPLOYMENT_MODE=sovereign",
    );
    test.skip(!status.needsSetup, "Requires empty database (zero users)");

    const email = `e2e-sovereign-${Date.now()}@example.com`;

    try {
      await page.goto("/setup");
      await expect(
        page.getByRole("heading", { name: "Welcome" }),
      ).toBeVisible();

      await page.locator("#setup-name").fill("E2E Sovereign Captain");
      await page.locator("#setup-email").fill(email);
      await page.locator("#setup-password").fill(E2E_DEPLOYMENT_PASSWORD);

      await page.getByRole("button", { name: "Launch Westara" }).click();

      await page.waitForURL((url) => isBridgeHomePathname(url.pathname));
      await expect(
        page.getByRole("heading", { name: BRIDGE_PAGE_HEADING }),
      ).toBeVisible();
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });
});
