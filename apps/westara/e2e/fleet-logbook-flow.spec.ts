import { LOGBOOK_E2E } from "@/lib/captain/logbook/e2e-contract-shared";
import { trackE2eSymbol } from "./helpers/cleanup";
import { clickReact } from "./helpers/clicks";
import { ensureFleetAccount } from "./helpers/fleet";
import {
  completeInstrumentSetupIfNeeded,
  expectFleetSymbolAbsent,
  filterFleetBySymbol,
  filterLogbookBySymbol,
  fleetPositionDetailHeading,
  fleetRowLocator,
  logBuyViaApi,
  logSellViaApi,
  openFleetMetadataViaNameColumn,
  openFleetPositionDetail,
  openLogbookFeedSheetFromEditStrip,
  openLogbookTransactionEdit,
  submitLogbookEdit,
  uniqueE2eSymbol,
  waitForFleetReady,
} from "./helpers/logbook";
import { gotoCaptain } from "./helpers/navigation";
import {
  expectLogbookFeedSaved,
  waitForLogbookPopulated,
} from "./helpers/pages";
import { captainSheet } from "./helpers/sheets";
import { expect, test } from "./test";

test.describe("Fleet logbook projection", () => {
  test.beforeEach(async ({ page }) => {
    await ensureFleetAccount(page);
  });

  test("fleet shows Log trade and position sheet", async ({ page }) => {
    const symbol = uniqueE2eSymbol();
    await logBuyViaApi(page, { symbol });

    await gotoCaptain(page, "/fleet");
    await waitForFleetReady(page);
    await expect(
      page.locator("header").getByRole("button", { name: /Log a trade/i }),
    ).toHaveCount(0);
    await filterFleetBySymbol(page, symbol);
    await expect(fleetRowLocator(page, symbol)).toBeVisible({
      timeout: 30_000,
    });

    await gotoCaptain(page, `/fleet?highlight=${encodeURIComponent(symbol)}`);
    const sheet = captainSheet(page);
    await expect(fleetPositionDetailHeading(sheet)).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      sheet.getByRole("button", { name: /Open in Activity/i }),
    ).toBeVisible();
  });

  test("logging a buy creates a fleet row after refresh", {
    tag: "@critical",
  }, async ({ page }) => {
    const symbol = uniqueE2eSymbol();
    await logBuyViaApi(page, { symbol });

    await gotoCaptain(page, "/fleet");
    await waitForFleetReady(page);
    await filterFleetBySymbol(page, symbol);
    await expect(fleetRowLocator(page, symbol)).toBeVisible({
      timeout: 30_000,
    });
  });

  test("fleet name column opens the position sheet on the name", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const symbol = uniqueE2eSymbol();
    await logBuyViaApi(page, { symbol, name: "Harbor Paper" });

    await gotoCaptain(page, "/fleet");
    await waitForFleetReady(page);
    const editSheet = await openFleetMetadataViaNameColumn(page, symbol);
    await expect(
      editSheet.getByLabel(/^(Nickname|Anzeigename)$/i),
    ).toBeVisible();
  });

  test("fleet edit saves nickname without listing wizard", async ({ page }) => {
    test.setTimeout(120_000);
    const symbol = uniqueE2eSymbol();
    const { accountId } = await logBuyViaApi(page, { symbol });

    await gotoCaptain(page, "/fleet");
    await waitForFleetReady(page);
    const editSheet = await openFleetPositionDetail(page, symbol, accountId);
    const nickname = editSheet.getByLabel("Nickname");
    await expect(nickname).toBeVisible({ timeout: 15_000 });
    await expect(editSheet.locator('input[name="pricingTicker"]')).toHaveCount(
      0,
    );
    await nickname.fill("Booking");

    await expect(editSheet.getByRole("button", { name: "Save" })).toBeEnabled({
      timeout: 10_000,
    });
    await editSheet.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Position updated")).toBeVisible({
      timeout: 30_000,
    });
  });

  test("selling the full position removes it from fleet", async ({ page }) => {
    const symbol = uniqueE2eSymbol();
    const quantity = 3;
    const { accountId } = await logBuyViaApi(page, {
      symbol,
      quantity: String(quantity),
      amount: "300",
    });

    await gotoCaptain(page, "/fleet");
    await waitForFleetReady(page);
    await filterFleetBySymbol(page, symbol);
    await expect(fleetRowLocator(page, symbol, accountId)).toBeVisible({
      timeout: 30_000,
    });

    await logSellViaApi(page, {
      symbol,
      accountId,
      quantity: String(quantity),
      amount: "300",
    });

    await expectFleetSymbolAbsent(page, symbol, accountId);
  });
});

test.describe("Logbook table refresh", () => {
  test.beforeEach(async ({ page }) => {
    await ensureFleetAccount(page);
  });

  test("editing a transaction updates quantity in the table without reload", async ({
    page,
  }) => {
    const symbol = uniqueE2eSymbol();
    await logBuyViaApi(page, { symbol, quantity: "3" });
    await gotoCaptain(page, "/log");
    await waitForLogbookPopulated(page);
    await openLogbookTransactionEdit(page, symbol);

    const sheet = page.getByTestId("logbook-trade-sheet");
    await sheet.getByLabel(/^Quantity$/i).fill("5");
    await submitLogbookEdit(page);

    await expect(sheet).toHaveCount(0, { timeout: 30_000 });

    const updatedRow = page.locator(`tr[aria-label*="Edit ${symbol}"]`).first();
    await expect(updatedRow).toBeVisible({ timeout: 30_000 });
    // FormattedAmount: sr-only + aria-hidden glyphs — innerText is "55".
    await expect(updatedRow.locator("td").nth(5)).toHaveAccessibleName("5");
  });

  /** Smoke: fee-only edit saves without instrument attach blocking orphan/known rows. */
  test("editing fee saves and closes the trade sheet", async ({ page }) => {
    const symbol = uniqueE2eSymbol();
    await logBuyViaApi(page, { symbol, quantity: "2", amount: "200" });
    await gotoCaptain(page, "/log");
    await waitForLogbookPopulated(page);
    await openLogbookTransactionEdit(page, symbol);

    const sheet = page.getByTestId("logbook-trade-sheet");
    await expect(sheet.getByTestId("logbook-type-select")).toBeVisible({
      timeout: 15_000,
    });
    // EN Fee / DE Gebühr — GermanNumberInput accepts locale decimal.
    await sheet.getByLabel(/^(Fee|Gebühr)$/i).fill("1,50");
    await submitLogbookEdit(page);
    await expect(sheet).toHaveCount(0, { timeout: 30_000 });
  });

  test("editing nickname keeps WKN, ISIN, and price listing", async ({
    page,
  }) => {
    const symbol = uniqueE2eSymbol();
    const renamed = `${symbol}X`;
    trackE2eSymbol(renamed);
    const wkn = "870747";
    const isin = "US5949181045";
    await logBuyViaApi(page, {
      symbol,
      quantity: "2",
      amount: "200",
      pricingTicker: "MSFT",
      wkn,
      isin,
    });
    await gotoCaptain(page, "/log");
    await waitForLogbookPopulated(page);
    await openLogbookTransactionEdit(page, symbol);

    const sheet = page.getByTestId(LOGBOOK_E2E.tradeSheet);
    const wknField = sheet.getByTestId(LOGBOOK_E2E.wknInput);
    const isinField = sheet.getByTestId(LOGBOOK_E2E.isinInput);
    await expect(wknField).toHaveValue(wkn);
    await expect(isinField).toHaveValue(isin);
    await expect(
      sheet.getByTestId(LOGBOOK_E2E.knownInstrumentStrip),
    ).toContainText("MSFT");

    await sheet.getByTestId(LOGBOOK_E2E.symbolInput).fill(renamed);

    // Debounce rematch used to wipe IDs after 300ms — retry past that window.
    await expect(async () => {
      await expect(wknField).toHaveValue(wkn);
      await expect(isinField).toHaveValue(isin);
      await expect(
        sheet.getByTestId(LOGBOOK_E2E.knownInstrumentStrip),
      ).toBeVisible();
      await expect(
        sheet.getByTestId(LOGBOOK_E2E.missingInstrumentStrip),
      ).toHaveCount(0);
    }).toPass({ timeout: 3_000 });

    await submitLogbookEdit(page);
    await expect(sheet).toHaveCount(0, { timeout: 30_000 });

    await openLogbookTransactionEdit(page, renamed);
    const reopened = page.getByTestId(LOGBOOK_E2E.tradeSheet);
    await expect(reopened.getByTestId(LOGBOOK_E2E.wknInput)).toHaveValue(wkn);
    await expect(reopened.getByTestId(LOGBOOK_E2E.isinInput)).toHaveValue(isin);
    await expect(
      reopened.getByTestId(LOGBOOK_E2E.knownInstrumentStrip),
    ).toContainText("MSFT");
  });

  test("fleet book line offers sync only when activity is out of sync", async ({
    page,
  }) => {
    await gotoCaptain(page, "/fleet");
    await waitForFleetReady(page);

    const outOfSync = page.getByText(/out of sync with Activity/i);
    const syncBtn = page.getByRole("button", { name: /Sync from Activity/i });
    const drifted = (await outOfSync.count()) > 0;

    if (!drifted) {
      await expect(syncBtn).toHaveCount(0);
      return;
    }

    await expect(syncBtn).toBeVisible();
    await expect(async () => {
      const syncDone = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          response.url().includes("/api/fleet/reconcile") &&
          response.ok(),
        { timeout: 20_000 },
      );
      await syncBtn.click();
      const syncResponse = await syncDone;
      const body = (await syncResponse.json()) as {
        ok?: boolean;
        mode?: string;
      };
      expect(body.ok).toBe(true);
      expect(body.mode).toBe("heal");
    }).toPass({ timeout: 45_000 });
  });

  test("saving live feed from edit sheet updates strip without reload", async ({
    page,
  }) => {
    const symbol = uniqueE2eSymbol();
    await logBuyViaApi(page, { symbol });
    await gotoCaptain(page, "/log");
    // Instrument strip lives on the logbook list (not inside the trade edit sheet).
    await filterLogbookBySymbol(page, symbol);
    await openLogbookFeedSheetFromEditStrip(page, symbol);
    await completeInstrumentSetupIfNeeded(page);

    const saveDone = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().includes("/api/instruments") &&
        response.ok(),
      { timeout: 30_000 },
    );
    await clickReact(
      page.getByRole("button", {
        name: /Save listing|Save feed|Listing speichern/i,
      }),
    );
    const saveResponse = await saveDone;
    const saveBody = (await saveResponse.json()) as {
      ok?: boolean;
      instrument?: { symbol?: string; pricingTicker?: string };
    };
    expect(saveBody.ok).toBe(true);
    expect(saveBody.instrument?.symbol?.toUpperCase()).toBe(symbol);
    expect(saveBody.instrument?.pricingTicker?.trim().length).toBeGreaterThan(
      0,
    );

    await expectLogbookFeedSaved(page);

    // Highlight opens the position detail sheet; table cells under the overlay
    // are often reported as hidden — assert on the sheet (the intentional UX).
    await gotoCaptain(page, `/fleet?highlight=${encodeURIComponent(symbol)}`);
    const detailSheet = captainSheet(page);
    await expect(fleetPositionDetailHeading(detailSheet)).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      detailSheet.getByRole("heading", {
        name: new RegExp(symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"),
      }),
    ).toBeVisible({ timeout: 15_000 });
    // Price-mark meta always includes the listing ticker; when feed is not calm
    // live it may be joined with status ("MSFT · Unresolved") so exact match fails.
    const listing = saveBody.instrument?.pricingTicker?.trim().toUpperCase();
    if (listing) {
      const listingRe = new RegExp(
        `\\b${listing.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
      );
      await expect(detailSheet.getByText(listingRe).first()).toBeVisible({
        timeout: 20_000,
      });
    }
  });
});
