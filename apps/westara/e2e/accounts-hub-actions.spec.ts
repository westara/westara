import {
  accountHubAction,
  createAccountViaApi,
  deleteAccountViaApi,
  openAccountHubByName,
} from "./helpers/accounts";
import {
  getHouseholdBillingState,
  restoreE2eHouseholdBillingPlan,
} from "./helpers/billing-trial";
import { ensureFleetAccount } from "./helpers/fleet";
import {
  grantE2eHouseholdFamilyPlan,
  householdIdFromOverview,
} from "./helpers/household-invite";
import { logBuyViaApi } from "./helpers/logbook";
import { gotoCaptain } from "./helpers/navigation";
import { waitForAccountsReady } from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Account hub type-aware quick actions", () => {
  test("empty cash hub hides fleet and equity jargon", async ({
    page,
    request,
  }) => {
    const name = `E2E Cash Hub ${Date.now()}`;
    const accountId = await createAccountViaApi(request, {
      name,
      accountType: "bank_cash",
    });

    try {
      await gotoCaptain(page, "/accounts");
      await waitForAccountsReady(page);
      await openAccountHubByName(page, name);

      const sheet = page.locator(".accounts-hub-sheet");
      const booking = page.getByTestId("account-hub-add-booking");
      await expect(booking).toBeVisible();
      await expect(booking).toHaveAttribute(
        "href",
        new RegExp(
          `accountId=${accountId}.*create=1|create=1.*accountId=${accountId}`,
        ),
      );
      await expect(
        accountHubAction(page, /Set opening balance/i),
      ).toBeVisible();
      await expect(
        accountHubAction(page, /View (fleet positions|holdings)/i),
      ).toHaveCount(0);
      await expect(
        accountHubAction(
          page,
          /View cash balance|Open in Holdings|Bargeldbestand|In Positionen öffnen/i,
        ),
      ).toHaveCount(0);
      await expect(accountHubAction(page, /Record withdrawal/i)).toHaveCount(0);
      const actualsJump = accountHubAction(
        page,
        /This account's Income & expenses|Einnahmen & Ausgaben dieses Kontos|Open Income & expenses|Einnahmen & Ausgaben öffnen/i,
      );
      await expect(actualsJump).toBeVisible();
      await expect(actualsJump).toHaveAttribute(
        "href",
        new RegExp(`accountId=${accountId}`),
      );
      await expect(accountHubAction(page, /View Activity/i)).toHaveCount(0);
      // Cash hubs label the primary metric Balance (not fleet "Holdings").
      await expect(sheet.getByText("Balance", { exact: true })).toBeVisible();
      await expect(
        sheet.getByText(
          /starting balance|import a statement|Eröffnungssaldo setzen oder Kontoauszug/i,
        ),
      ).toBeVisible();
    } finally {
      await deleteAccountViaApi(request, accountId);
    }
  });

  test("empty BTC wallet hub hides fleet positions", async ({
    page,
    request,
  }) => {
    const name = `E2E BTC Hub ${Date.now()}`;
    const accountId = await createAccountViaApi(request, {
      name,
      accountType: "btc_wallet",
    });

    try {
      await gotoCaptain(page, "/accounts");
      await waitForAccountsReady(page);
      await openAccountHubByName(page, name);

      const sheet = page.locator(".accounts-hub-sheet");
      const booking = page.getByTestId("account-hub-add-booking");
      await expect(booking).toBeVisible();
      await expect(booking).toHaveAttribute("href", /\/log\?create=1/);
      await expect(accountHubAction(page, /Set opening balance/i)).toHaveCount(
        0,
      );
      await expect(accountHubAction(page, /View Activity/i)).toBeVisible();
      await expect(
        accountHubAction(page, /View (fleet positions|holdings)/i),
      ).toHaveCount(0);
      await expect(
        accountHubAction(page, /View Bitcoin BTC holdings/i),
      ).toHaveCount(0);
      // Non-cash hubs use "Value" for the primary metric.
      await expect(sheet.getByText("Value", { exact: true })).toBeVisible();
      // Empty wallet: Connect zpub is gold primary; Buchung is the outline create.
      await expect(
        sheet.getByRole("button", { name: /Connect zpub|zpub verbinden/i }),
      ).toBeVisible();
      // Empty-wallet hint (distinct from the outline opening-balance CTA above).
      await expect(
        sheet.getByText(
          /Connect a zpub or set an opening balance|zpub verbinden für|zpub verbinden oder/i,
        ),
      ).toBeVisible();
      // No bank AIS chrome on BTC — chain lives under Watch-only.
      // Empty wallet is manual: no error pill (bank or chain).
      await expect(
        sheet.getByText(
          /Check bank link|Bank-Link prüfen|Check chain link|Chain-Link prüfen|Open Banking|Link-Problem/i,
        ),
      ).toHaveCount(0);
    } finally {
      await deleteAccountViaApi(request, accountId);
    }
  });

  test("cash hub opens the bank connect sheet when AIS is configured", {
    tag: "@critical",
  }, async ({ page, request }) => {
    const aisRes = await request.get("/api/bank-ais/status");
    expect(aisRes.ok()).toBeTruthy();
    const ais = (await aisRes.json()) as { configured?: boolean };
    test.skip(
      ais.configured !== true,
      "Requires FINAPI / AIS adapter configured (CI stubs it on the critical step)",
    );

    const name = `E2E Bank Connect ${Date.now()}`;
    const accountId = await createAccountViaApi(request, {
      name,
      accountType: "bank_cash",
    });

    const householdRes = await request.get("/api/settings/household");
    expect(householdRes.ok()).toBeTruthy();
    const ids = householdIdFromOverview(
      (await householdRes.json()) as {
        overview?: { id: string; ownerId: string };
      },
    );
    if (!ids) {
      throw new Error("Expected household overview for bank connect hub");
    }
    const priorBilling = await getHouseholdBillingState(ids.householdId);
    await grantE2eHouseholdFamilyPlan(ids.householdId);

    try {
      await gotoCaptain(page, "/accounts");
      await waitForAccountsReady(page);
      await openAccountHubByName(page, name);

      const hub = page.locator(".accounts-hub-sheet");
      const connect = hub.getByRole("button", {
        name: /Connect bank|Bank verbinden/i,
      });
      await expect(connect).toBeVisible();
      await connect.click();

      const sheet = page.getByRole("dialog").filter({
        has: page.getByRole("heading", {
          name: /Connect your bank|Bank verbinden/i,
        }),
      });
      await expect(sheet).toBeVisible();
    } finally {
      if (priorBilling) {
        await restoreE2eHouseholdBillingPlan(ids.householdId, priorBilling);
      }
      await deleteAccountViaApi(request, accountId);
    }
  });

  // Not @critical — AIS-off twin of the connect-sheet test; keeps PR net ≤15.
  test("cash hub shows unavailable bank path when AIS is off", async ({
    page,
    request,
  }) => {
    const aisRes = await request.get("/api/bank-ais/status");
    expect(aisRes.ok()).toBeTruthy();
    const ais = (await aisRes.json()) as { configured?: boolean };
    test.skip(
      ais.configured === true,
      "AIS adapter is configured — connect-sheet test covers this",
    );

    const name = `E2E Bank Unavailable ${Date.now()}`;
    const accountId = await createAccountViaApi(request, {
      name,
      accountType: "bank_cash",
    });

    const householdRes = await request.get("/api/settings/household");
    expect(householdRes.ok()).toBeTruthy();
    const ids = householdIdFromOverview(
      (await householdRes.json()) as {
        overview?: { id: string; ownerId: string };
      },
    );
    if (!ids) {
      throw new Error("Expected household overview for unavailable bank hub");
    }
    const priorBilling = await getHouseholdBillingState(ids.householdId);
    await grantE2eHouseholdFamilyPlan(ids.householdId);

    try {
      await gotoCaptain(page, "/accounts");
      await waitForAccountsReady(page);
      await openAccountHubByName(page, name);

      const hub = page.locator(".accounts-hub-sheet");
      await expect(
        hub.getByRole("button", {
          name: /Connect bank|Bank verbinden/i,
        }),
      ).toHaveCount(0);
      await expect(
        hub.getByText(
          /Cash in Income & expenses · depot trades in Activity|Giro in Einnahmen & Ausgaben · Depotumsätze ins Buch/,
        ),
      ).toBeVisible();
    } finally {
      if (priorBilling) {
        await restoreE2eHouseholdBillingPlan(ids.householdId, priorBilling);
      }
      await deleteAccountViaApi(request, accountId);
    }
  });

  test("funded portfolio hub offers fleet positions", {
    tag: "@critical",
  }, async ({ page }) => {
    await ensureFleetAccount(page);
    await logBuyViaApi(page);
    // Hub uses live positionCount from holdings projection.
    const rebuild = await page.request.post("/api/fleet/rebuild", {
      data: { backfill: true, dryRun: false },
    });
    expect(rebuild.ok()).toBeTruthy();

    await gotoCaptain(page, "/accounts");
    await waitForAccountsReady(page);
    await openAccountHubByName(page, "Brokerage");

    const sheet = page.locator(".accounts-hub-sheet");
    // Product copy: “View holdings” (legacy “View fleet positions” accepted).
    const fleet = accountHubAction(page, /View (fleet positions|holdings)/i);
    await expect(fleet).toBeVisible();
    await expect(fleet).toHaveAttribute("href", /\/fleet\?accountId=/);
    await expect(accountHubAction(page, /View Activity/i)).toBeVisible();
    await expect(accountHubAction(page, /Record withdrawal/i)).toHaveCount(0);
    // Portfolio metric label is Value; count lives in a separate Positions stat.
    await expect(sheet.getByText("Value", { exact: true })).toBeVisible();
    const valueRegion = sheet.getByRole("region", { name: "Value" });
    await expect(
      valueRegion.getByText("Positions", { exact: true }),
    ).toBeVisible();
    await expect(valueRegion.locator("dd").first()).not.toHaveText("0");
  });

  test("cash hub Actuals jump scopes inbox to that account", async ({
    page,
    request,
  }) => {
    const stamp = Date.now();
    const giroName = `E2E Giro Scope ${stamp}`;
    const sparName = `E2E Spar Scope ${stamp}`;
    const giroPayee = `E2E giro booking ${stamp}`;
    const sparPayee = `E2E spar booking ${stamp}`;
    const giroId = await createAccountViaApi(request, {
      name: giroName,
      accountType: "bank_cash",
    });
    const sparId = await createAccountViaApi(request, {
      name: sparName,
      accountType: "bank_cash",
    });

    try {
      const giroTx = await request.post("/api/budget/transactions", {
        data: {
          date: "2026-09-10",
          payee: giroPayee,
          amount: 11,
          flow: "expense",
          category: "Groceries",
          accountId: giroId,
        },
      });
      expect(giroTx.status()).toBe(201);
      const sparTx = await request.post("/api/budget/transactions", {
        data: {
          date: "2026-09-10",
          payee: sparPayee,
          amount: 22,
          flow: "expense",
          category: "Groceries",
          accountId: sparId,
        },
      });
      expect(sparTx.status()).toBe(201);

      await gotoCaptain(page, "/accounts");
      await waitForAccountsReady(page);
      await openAccountHubByName(page, giroName);
      const actualsJump = accountHubAction(
        page,
        /This account's Income & expenses|Einnahmen & Ausgaben dieses Kontos|Open Income & expenses|Einnahmen & Ausgaben öffnen/i,
      );
      await Promise.all([
        page.waitForURL(/\/budget\/spend\?.*accountId=/, {
          waitUntil: "domcontentloaded",
        }),
        actualsJump.click(),
      ]);
      await expect(
        page.getByRole("button", { name: new RegExp(giroName, "i") }),
      ).toBeVisible({ timeout: 10_000 });
      // Trailing 5+ digits become a muted memo line, so the full payee is the
      // cell accessible name — not one getByText node. Exact, because the
      // category cell is named "Category for <payee>: …".
      await expect(
        page.getByRole("cell", { name: giroPayee, exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("cell", { name: sparPayee })).toHaveCount(0);
    } finally {
      await deleteAccountViaApi(request, giroId);
      await deleteAccountViaApi(request, sparId);
    }
  });
});
