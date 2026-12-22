import { BRIDGE_ACTIVATION_DISMISSED_KEY } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  deleteUserByEmailForE2e,
  E2E_DEPLOYMENT_PASSWORD,
  fetchSetupStatus,
} from "./helpers/deployment";
import { isBridgeHomePathname } from "./helpers/pages";
import { expect, test } from "./test";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("@sovereign family wealth progressive onboarding", () => {
  test("shows activation checklist on first bridge visit for empty sovereign captain", {
    tag: "@sovereign",
  }, async ({ page }) => {
    const status = await fetchSetupStatus(page.request);
    test.skip(
      status.mode !== "sovereign",
      "Requires DEPLOYMENT_MODE=sovereign",
    );
    test.skip(!status.needsSetup, "Requires empty database (zero users)");

    const email = `e2e-fw-onboard-${Date.now()}@example.com`;

    try {
      await page.goto("/setup");
      await page.locator("#setup-name").fill("E2E Onboard Captain");
      await page.locator("#setup-email").fill(email);
      await page.locator("#setup-password").fill(E2E_DEPLOYMENT_PASSWORD);
      await page.getByRole("button", { name: "Launch Westara" }).click();
      await page.waitForURL((url) => isBridgeHomePathname(url.pathname));

      const checklist = page.getByTestId("bridge-activation-checklist");
      await expect(checklist).toBeVisible();
      await expect(page.getByRole("heading", { name: "Set up" })).toBeVisible();

      await expect(
        page.getByText("Bring in bookings", { exact: true }).first(),
      ).toBeVisible();
      await expect(
        page.getByText("Add a depot", { exact: true }).first(),
      ).toBeVisible();
      const compactActivity = page.getByRole("button", {
        name: "Bring in bookings",
      });
      if ((await compactActivity.count()) > 0) {
        await compactActivity.click();
      }
      await expect(
        page.getByRole("button", { name: "Import a statement" }),
      ).toBeVisible();

      const dismissPost = page.waitForResponse(
        (res) =>
          res.url().includes("/api/bridge/setup-progress") &&
          res.request().method() === "POST",
      );
      await page.getByTestId("bridge-activation-dismiss").click();
      await dismissPost;
      await expect(checklist).toHaveCount(0);
      // No sticky resume under the headline — re-entry is header ring only.
      await expect(page.getByTestId("bridge-activation-resume")).toHaveCount(0);

      await page.reload();
      await expect(checklist).toHaveCount(0);
      // Dismiss is scoped per user: `…v5.dismissed.<userId>`
      await expect(
        page.evaluate((base) => {
          const prefix = `${base}.`;
          return Object.keys(window.localStorage).some(
            (k) =>
              k.startsWith(prefix) && window.localStorage.getItem(k) === "1",
          );
        }, BRIDGE_ACTIVATION_DISMISSED_KEY),
      ).resolves.toBe(true);

      // Header ring opens the step menu. “View setup” reopens the accordion.
      await page.getByTestId("captain-bar-getting-started").click();
      await page.getByTestId("captain-setup-menu-overview").click();
      await expect(checklist).toBeVisible();
      await expect(
        page.evaluate((base) => {
          const prefix = `${base}.`;
          return Object.keys(window.localStorage).some(
            (k) =>
              k.startsWith(prefix) && window.localStorage.getItem(k) === "1",
          );
        }, BRIDGE_ACTIVATION_DISMISSED_KEY),
      ).resolves.toBe(false);
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });
});
