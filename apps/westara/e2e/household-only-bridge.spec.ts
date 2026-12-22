import {
  FAMILY_WEALTH_BRIDGE_EMPTY_TITLE,
  FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_TITLE,
} from "@/lib/captain/core/family-wealth-copy-shared";
import { ensureE2eCashAccountId } from "./helpers/budget-fixtures";
import {
  deleteUserByEmailForE2e,
  E2E_DEPLOYMENT_PASSWORD,
  fetchSetupStatus,
} from "./helpers/deployment";
import { isBridgeHomePathname } from "./helpers/pages";
import { expect, test } from "./test";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("@sovereign household-only bridge overview", () => {
  test("shows family wealth overview instead of fleet empty state", {
    tag: "@sovereign",
  }, async ({ page }) => {
    const status = await fetchSetupStatus(page.request);
    test.skip(
      status.mode !== "sovereign",
      "Requires DEPLOYMENT_MODE=sovereign",
    );
    test.skip(!status.needsSetup, "Requires empty database (zero users)");

    const email = `e2e-hh-only-${Date.now()}@example.com`;

    try {
      await page.goto("/setup");
      await page.locator("#setup-name").fill("E2E Household Captain");
      await page.locator("#setup-email").fill(email);
      await page.locator("#setup-password").fill(E2E_DEPLOYMENT_PASSWORD);
      await page.getByRole("button", { name: "Launch Westara" }).click();
      await page.waitForURL((url) => isBridgeHomePathname(url.pathname));

      const accountId = await ensureE2eCashAccountId(page.request);
      const txRes = await page.request.post("/api/budget/transactions", {
        data: {
          date: "2026-07-09",
          payee: "E2E Household Grocery",
          amount: 42.5,
          category: "Groceries",
          flow: "expense",
          accountId,
        },
      });
      expect(txRes.ok()).toBeTruthy();

      await page.reload();
      await expect(
        page.getByRole("heading", {
          name: FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_TITLE,
        }),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.getByRole("heading", { name: FAMILY_WEALTH_BRIDGE_EMPTY_TITLE }),
      ).toHaveCount(0);
      await expect(page.locator("[data-family-wealth-overview]")).toBeVisible();
    } finally {
      await deleteUserByEmailForE2e(email);
    }
  });
});
