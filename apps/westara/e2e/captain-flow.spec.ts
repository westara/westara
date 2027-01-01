import {
  accountsTableRow,
  E2E_TRADE_ACCOUNT_NAME,
  openAccountEditFromHub,
  openAccountHub,
  openAccountHubByName,
  openAccountLogbookFromHub,
} from "./helpers/accounts";
import { fetchDeploymentRuntime } from "./helpers/deployment";
import { ensureFleetAccount } from "./helpers/fleet";
import {
  dismissCreateTradeSheet,
  expectCreateTradeSheet,
} from "./helpers/logbook";
import { gotoCaptain } from "./helpers/navigation";
import {
  accountsNetWorthBand,
  accountsPageHeading,
  BRIDGE_PAGE_HEADING,
  captainMain,
  expectBridgeAumVisible,
  waitForIntegrationsReady,
  waitForLogbookReady,
} from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Captain core flow", () => {
  test("bridge → fleet → accounts → profile → integrations", {
    tag: "@critical",
  }, async ({ page }) => {
    await ensureFleetAccount(page);
    await gotoCaptain(page, "/bridge");
    await expect(
      page.getByRole("heading", { name: BRIDGE_PAGE_HEADING }),
    ).toBeVisible();
    await expectBridgeAumVisible(page);

    // Prefer hard navigation — soft sidebar clicks can no-op under toast/consent races.
    // Radar is ops-staff preview only (coming soon); Fleet is the public portfolio surface.
    await gotoCaptain(page, "/fleet");
    await expect(
      page.getByRole("heading", {
        name: /Holdings|Finanzwerte|Anlagen|Positionen|Fleet/i,
      }),
    ).toBeVisible({ timeout: 60_000 });

    // Phase 6 — Accounts registry (post-import)
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Accounts" })
      .click();
    await page.waitForURL("**/accounts");
    await expect(accountsPageHeading(page)).toBeVisible();
    await expect(accountsNetWorthBand(page)).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: /^Events$|^Ereignisse$/ }),
    ).toBeVisible();
    // Footer link only (no mid-page Integrations section label).
    await expect(
      captainMain(page).getByRole("link", {
        name: /Open Integrations|Integrationen öffnen/i,
      }),
    ).toBeVisible();

    await openAccountHubByName(page, E2E_TRADE_ACCOUNT_NAME);
    await openAccountLogbookFromHub(page);
    await waitForLogbookReady(page);

    const accountId = new URL(page.url()).searchParams.get("accountId");
    expect(accountId).toBeTruthy();
    await gotoCaptain(page, `/log?create=1&accountId=${accountId}`, {
      searchMayBeConsumed: true,
    });
    await expectCreateTradeSheet(page);
    await dismissCreateTradeSheet(page);

    await gotoCaptain(page, "/accounts");
    // Cash rows keep the Activity label and open Actuals. The trade account stays on the logbook.
    await page
      .getByRole("button", { name: /Search pages and actions/i })
      .click();
    // Command palette input is exposed as combobox (Base UI); accept searchbox too.
    const searchBox = page
      .getByRole("combobox", { name: /Search pages and actions/i })
      .or(page.getByRole("searchbox", { name: /Search pages and actions/i }));
    await expect(searchBox).toBeVisible({ timeout: 10_000 });
    await searchBox.fill(E2E_TRADE_ACCOUNT_NAME);
    await page
      .getByRole("option", { name: `Activity · ${E2E_TRADE_ACCOUNT_NAME}` })
      .first()
      .click();
    await page.waitForURL("**/log?accountId=*", { timeout: 30_000 });
    await waitForLogbookReady(page);

    await gotoCaptain(page, "/accounts");
    const accountsRow = accountsTableRow(page);
    await expect(accountsRow).toBeVisible();
    // Free accent color well retired — type owns accent; no color input on rows.
    await expect(accountsRow.locator('input[type="color"]')).toHaveCount(0);
    // Row click opens the hub; footer Edit account opens the form sheet.
    await openAccountHub(page);
    const editSheet = await openAccountEditFromHub(page);
    await expect(
      editSheet.getByText(/Edit account|Konto bearbeiten/i).first(),
    ).toBeVisible();
    await expect(
      page.getByText("Account overview", { exact: true }).filter({
        visible: true,
      }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(editSheet).toHaveCount(0);

    // Phase 6 — Profile (dense settings list)
    await gotoCaptain(page, "/settings/profile");
    await expect(
      captainMain(page).getByRole("heading", { name: "Profile" }),
    ).toBeVisible();
    await expect(
      captainMain(page).getByRole("heading", { name: "Account", exact: true }),
    ).toBeVisible();
    await expect(
      captainMain(page).getByRole("heading", {
        name: /Preferences|Präferenzen/,
        exact: true,
      }),
    ).toBeVisible();

    await gotoCaptain(page, "/settings/security");
    await expect(
      captainMain(page).getByRole("heading", {
        name: /Security|Sicherheit/,
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      captainMain(page).getByText("Password", { exact: true }),
    ).toBeVisible();
    await expect(
      captainMain(page).getByRole("heading", {
        name: /Two-factor authentication|Zwei-Faktor-Authentifizierung/,
      }),
    ).toBeVisible();

    // Phase 6 — Integrations (category sections render in one scrollable page)
    await gotoCaptain(page, "/settings/integrations");
    const runtime = await fetchDeploymentRuntime(page.request);
    await waitForIntegrationsReady(page, {
      aiCard: runtime.mode !== "sovereign",
    });
    const integrationsMain = captainMain(page);
    await expect(
      integrationsMain.getByRole("heading", { name: "Live market data" }),
    ).toBeVisible();
    await expect(
      integrationsMain.getByRole("heading", { name: "Banks & brokers" }),
    ).toBeVisible();
  });
});
