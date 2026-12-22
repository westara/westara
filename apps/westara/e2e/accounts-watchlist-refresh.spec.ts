import { openAccountEditByName } from "./helpers/accounts";
import { E2E_CAPTAIN_EMAIL } from "./helpers/auth";
import { clickDialogAction, clickReact } from "./helpers/clicks";
import {
  grantE2eCaptainRadarStaff,
  revokeE2eCaptainRadarStaff,
} from "./helpers/deployment";
import { gotoCaptain } from "./helpers/navigation";
import { waitForAccountsReady } from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Accounts and watchlist refresh after mutations", () => {
  test("accounts delete removes row from table", async ({ page, request }) => {
    const name = `E2E Refresh Acct ${Date.now()}`;
    const createRes = await request.post("/api/settings/accounts", {
      data: { name, accountType: "bank_portfolio" },
    });
    expect(createRes.ok()).toBeTruthy();
    const created = (await createRes.json()) as { account?: { id?: string } };
    const accountId = created.account?.id;

    try {
      await gotoCaptain(page, "/accounts");
      await waitForAccountsReady(page);
      const table = page.locator(".fleet-table-shell");
      await expect(table.getByText(name, { exact: true }).first()).toBeVisible({
        timeout: 15_000,
      });

      const sheet = await openAccountEditByName(page, name);
      const deleteEmpty = sheet.getByRole("button", {
        name: /Delete (empty )?account/i,
      });
      await expect(deleteEmpty).toBeVisible({ timeout: 15_000 });

      await clickReact(deleteEmpty);
      const confirm = page
        .getByRole("alertdialog")
        .getByRole("button", { name: /Delete account/i });
      await expect(confirm).toBeVisible({ timeout: 10_000 });

      const deleteDone = page.waitForResponse(
        (response) =>
          response.request().method() === "DELETE" &&
          response.url().includes("/api/settings/accounts") &&
          response.ok(),
        { timeout: 30_000 },
      );
      await clickDialogAction(confirm);
      await deleteDone;

      await expect(async () => {
        await expect(table.getByText(name, { exact: true })).toHaveCount(0);
      }).toPass({ timeout: 20_000 });
    } finally {
      // Belt-and-suspenders: orphaned E2E accounts from prior flakes
      if (accountId) {
        await request
          .delete(`/api/settings/accounts/${accountId}`)
          .catch(() => undefined);
      }
    }
  });

  test("watchlist remove updates the list", async ({ page, request }) => {
    // Radar staff preview — grant only for this test, then revoke so other suites stay non-staff.
    await grantE2eCaptainRadarStaff(E2E_CAPTAIN_EMAIL);

    const symbol = `E2E${String(Date.now()).slice(-6)}`;
    const createRes = await request.post("/api/watchlist", {
      data: { symbol, assetClass: "us_equity", notes: null },
    });
    expect(createRes.ok()).toBeTruthy();
    const created = (await createRes.json()) as { row?: { id?: string } };
    const watchlistId = created.row?.id;

    try {
      await gotoCaptain(page, "/radar?tab=watchlist");
      await expect(page.getByRole("heading", { name: "Watch" })).toBeVisible({
        timeout: 30_000,
      });
      const table = page.locator(".fleet-table-shell");
      await expect(
        table.getByText(symbol, { exact: true }).first(),
      ).toBeVisible({ timeout: 15_000 });

      await clickReact(
        page.getByRole("button", { name: new RegExp(`Remove ${symbol}`, "i") }),
      );

      await expect(async () => {
        await expect(table.getByText(symbol, { exact: true })).toHaveCount(0);
      }).toPass({ timeout: 20_000 });
    } finally {
      if (watchlistId) {
        await request
          .delete(`/api/watchlist/${watchlistId}`)
          .catch(() => undefined);
      }
      await revokeE2eCaptainRadarStaff(E2E_CAPTAIN_EMAIL).catch(
        () => undefined,
      );
    }
  });
});
