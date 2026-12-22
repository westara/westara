import { expect, type Locator, type Page } from "@playwright/test";
import {
  LOGBOOK_CREATE_TITLE_PATTERN,
  LOGBOOK_E2E,
} from "@/lib/captain/logbook/e2e-contract-shared";
import { E2E_TRADE_ACCOUNT_NAME, getAccountIdByName } from "./accounts";
import { trackE2eSymbol, trackE2eTransaction } from "./cleanup";
import { dispatchDomClick } from "./clicks";
import { gotoCaptain } from "./navigation";
import {
  captainMain,
  expectLogbookEditSheet,
  logbookSearchInput,
  logbookSymbolInTable,
  waitForLogbookPopulated,
} from "./pages";
import { captainSheet } from "./sheets";

export function uniqueE2eSymbol(prefix = "E2E") {
  return `${prefix}${Date.now().toString().slice(-6)}`;
}

export async function getFirstAccountId(
  page: Page,
  accountName = E2E_TRADE_ACCOUNT_NAME,
): Promise<string> {
  return getAccountIdByName(page, accountName);
}

type LogBuyOptions = {
  symbol?: string;
  accountId?: string;
  quantity?: string;
  amount?: string;
  /** Company name. The folded Name cell shows the nickname control only when this differs from the ticker. */
  name?: string;
  /** Live-price lookup key — defaults to a quotable US ticker for E2E feed tests. */
  pricingTicker?: string;
  wkn?: string;
  isin?: string;
};

function tradeSheet(page: Page) {
  return page.getByTestId(LOGBOOK_E2E.tradeSheet);
}

function symbolInputIn(sheet: Locator) {
  return sheet.getByTestId(LOGBOOK_E2E.symbolInput);
}

/** Desktop + mobile chrome each expose a submit control — target the footer rail. */
export function logbookSubmitButton(page: Page) {
  return tradeSheet(page)
    .getByLabel("Form actions")
    .getByRole("button", { name: /^(Log a trade|Save changes)$/ });
}

/** Create-mode trade sheet is open with the symbol field ready. */
export async function expectCreateTradeSheet(page: Page) {
  const sheet = tradeSheet(page);
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  await expect(
    sheet.getByRole("heading", { name: LOGBOOK_CREATE_TITLE_PATTERN }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(symbolInputIn(sheet)).toBeVisible({ timeout: 30_000 });
  return sheet;
}

/**
 * Opens manual create from the Logbook ⋯ menu (manual is never a FAB).
 * Prefer `?create=1` deep links for setup; this covers the UX path.
 */
export async function openLogbookManualCreate(page: Page) {
  const main = captainMain(page);
  const options = main.getByRole("button", {
    name: /Activity options|Verlauf-Optionen/i,
  });
  await expect(options).toBeVisible({ timeout: 30_000 });
  await expect(options).toBeEnabled({ timeout: 15_000 });

  await expect(async () => {
    const trade = tradeSheet(page);
    if (await trade.isVisible().catch(() => false)) return;
    const menuItem = page.getByTestId("logbook-log-trade-manually");
    if (!(await menuItem.isVisible().catch(() => false))) {
      await options.click({ timeout: 5_000 });
    }
    await expect(menuItem).toBeVisible({ timeout: 5_000 });
    await menuItem.click({ timeout: 5_000 });
    await expect(trade).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });

  return expectCreateTradeSheet(page);
}

/** Closes the create sheet so later logbook navigations are not obscured. */
export async function dismissCreateTradeSheet(page: Page) {
  const sheet = tradeSheet(page);
  if ((await sheet.count()) === 0) return;
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(() => {
    sessionStorage.removeItem("captain:logbook-create-pending");
  });
}

async function selectLogbookTransactionType(page: Page, type: "buy" | "sell") {
  const sheet = tradeSheet(page);
  const label = type === "buy" ? "Buy" : "Sell";
  const lens = sheet.getByRole("group", { name: "Transaction type" });
  if ((await lens.count()) > 0) {
    await lens.getByRole("button", { name: label, exact: true }).click();
    return;
  }
  const trigger = sheet.getByRole("button", { name: "Transaction type" });
  await trigger.click();
  await page
    .getByRole("menu")
    .getByRole("menuitemradio", { name: label, exact: true })
    .click();
}

/** Waits until ?create=1 deep link has opened the sheet and URL cleanup finished. */
async function waitForCreateTradeSheetReady(page: Page, accountId: string) {
  await expect(async () => {
    const url = new URL(page.url());
    expect(url.pathname.endsWith("/log")).toBe(true);
    expect(url.searchParams.has("create")).toBe(false);

    const sheet = tradeSheet(page);
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await expect(symbolInputIn(sheet)).toBeVisible({ timeout: 10_000 });

    const accountRadio = sheet.locator(
      `input[type="radio"][value="${accountId}"]`,
    );
    if ((await accountRadio.count()) > 0) {
      await expect(accountRadio).toBeChecked({ timeout: 10_000 });
    }
  }).toPass({ timeout: 60_000 });

  return tradeSheet(page);
}

async function fillSymbolWhenReady(sheet: Locator, symbol: string) {
  const symbolInput = symbolInputIn(sheet);
  await expect(async () => {
    await symbolInput.fill(symbol);
    await expect(symbolInput).toHaveValue(symbol);
  }).toPass({ timeout: 30_000 });
}

/** Runs the live quote probe when the instrument setup panel is open. */
export async function completeInstrumentSetupIfNeeded(
  page: Page,
  sheet: Locator = page.getByRole("dialog").last(),
) {
  const testButton = sheet.getByRole("button", { name: "Test live quote" });
  const panelVisible = await testButton
    .waitFor({ state: "visible", timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  if (!panelVisible) return;

  await testButton.scrollIntoViewIfNeeded();
  await expect(testButton).toBeEnabled({ timeout: 15_000 });

  const testDone = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes("/api/instruments/test"),
    { timeout: 30_000 },
  );
  await testButton.click();
  const testResponse = await testDone;
  expect(testResponse.ok()).toBe(true);
  const testBody = (await testResponse.json()) as { ok?: boolean };
  expect(testBody.ok).toBe(true);
}

type LogTradeResult = {
  symbol: string;
  accountId: string;
  transactionId?: string;
};

function trackCreatedTransaction(
  body: { transaction?: { id?: string } },
  symbol: string,
): string | undefined {
  const transactionId = body.transaction?.id;
  if (transactionId) {
    trackE2eTransaction(transactionId, symbol);
  } else {
    trackE2eSymbol(symbol);
  }
  return transactionId;
}

/** Seeds a buy via API — preferred for setup; avoids App Router navigation races. */
export async function logBuyViaApi(
  page: Page,
  options: LogBuyOptions = {},
): Promise<LogTradeResult> {
  const symbol = (options.symbol ?? uniqueE2eSymbol()).toUpperCase();
  const pricingTicker = (options.pricingTicker ?? "MSFT").toUpperCase();
  const accountId = options.accountId ?? (await getFirstAccountId(page));
  const quantity = Number(options.quantity ?? 3);
  const amount = Number(options.amount ?? 300);
  const price = amount / quantity;
  const transactionDate = new Date().toISOString().slice(0, 10);

  const instrumentResponse = await page.request.post("/api/instruments", {
    data: {
      symbol,
      ...(options.name ? { name: options.name } : {}),
      assetClass: "us_equity",
      pricingTicker,
      wkn: options.wkn ?? null,
      isin: options.isin ?? null,
      verifyQuote: false,
    },
  });
  expect(instrumentResponse.ok()).toBe(true);

  const createResponse = await page.request.post("/api/logbook/transactions", {
    data: {
      accountId,
      symbol,
      ...(options.name ? { name: options.name } : {}),
      transactionType: "buy",
      transactionDate,
      quantity,
      price,
      amountEur: amount,
      instrument: {
        assetClass: "us_equity",
        pricingTicker,
        wkn: options.wkn ?? null,
        isin: options.isin ?? null,
        verifyQuote: false,
      },
    },
  });
  expect(createResponse.ok()).toBe(true);
  const createBody = (await createResponse.json()) as {
    transaction?: { id?: string };
  };
  const transactionId = trackCreatedTransaction(createBody, symbol);

  return { symbol, accountId, transactionId };
}

type LogSellOptions = {
  symbol: string;
  accountId: string;
  quantity?: string;
  amount?: string;
};

/** Seeds a sell via API — preferred when only fleet/logbook outcomes matter. */
export async function logSellViaApi(
  page: Page,
  options: LogSellOptions,
): Promise<void> {
  const quantity = Number(options.quantity ?? 3);
  const amount = Number(options.amount ?? 300);
  const price = amount / quantity;
  const transactionDate = new Date().toISOString().slice(0, 10);

  const createResponse = await page.request.post("/api/logbook/transactions", {
    data: {
      accountId: options.accountId,
      symbol: options.symbol.toUpperCase(),
      transactionType: "sell",
      transactionDate,
      quantity,
      price,
      amountEur: amount,
    },
  });
  expect(createResponse.ok()).toBe(true);
  const createBody = (await createResponse.json()) as {
    transaction?: { id?: string };
  };
  trackCreatedTransaction(createBody, options.symbol.toUpperCase());

  // Ensure holdings projection is fresh before fleet UI asserts (cache + rebuild).
  const rebuild = await page.request.post("/api/fleet/rebuild", {
    data: { backfill: true, dryRun: false },
  });
  expect(rebuild.ok()).toBe(true);
}

/** Creates a buy transaction via the logbook UI — use sparingly (one focused E2E). */
export async function logBuyViaLogbook(
  page: Page,
  options: LogBuyOptions = {},
): Promise<LogTradeResult> {
  const symbol = options.symbol ?? uniqueE2eSymbol();
  const accountId = options.accountId ?? (await getFirstAccountId(page));

  await gotoCaptain(page, `/log?create=1&accountId=${accountId}`, {
    searchMayBeConsumed: true,
  });
  await expectCreateTradeSheet(page);
  const sheet = await waitForCreateTradeSheetReady(page, accountId);

  await fillSymbolWhenReady(sheet, symbol);
  await completeInstrumentSetupIfNeeded(page);
  await sheet.getByLabel(/^Quantity$/i).fill(options.quantity ?? "3");
  await sheet.getByLabel(/^Amount$/i).fill(options.amount ?? "300");

  const createDone = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes("/api/logbook/transactions"),
    { timeout: 30_000 },
  );
  const addButton = logbookSubmitButton(page);
  await expect(addButton).toBeEnabled();
  await addButton.click();
  const createResponse = await createDone;
  expect(createResponse.ok()).toBe(true);
  const createBody = (await createResponse.json()) as {
    transaction?: { id?: string };
  };
  const transactionId = trackCreatedTransaction(createBody, symbol);

  await expect(logbookSymbolInTable(page, symbol)).toBeVisible({
    timeout: 30_000,
  });

  return { symbol, accountId, transactionId };
}

/** Creates a sell transaction via the logbook UI. */
export async function logSellViaLogbook(
  page: Page,
  options: LogSellOptions,
): Promise<void> {
  await gotoCaptain(page, `/log?create=1&accountId=${options.accountId}`, {
    searchMayBeConsumed: true,
  });
  await expectCreateTradeSheet(page);
  const sheet = await waitForCreateTradeSheetReady(page, options.accountId);

  await selectLogbookTransactionType(page, "sell");
  await fillSymbolWhenReady(sheet, options.symbol);
  await sheet.getByLabel(/^Quantity$/i).fill(options.quantity ?? "3");
  await sheet.getByLabel(/^Amount$/i).fill(options.amount ?? "300");

  const createDone = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes("/api/logbook/transactions"),
    { timeout: 30_000 },
  );
  const addButton = logbookSubmitButton(page);
  await expect(addButton).toBeEnabled();
  await addButton.click();
  const createResponse = await createDone;
  if (!createResponse.ok()) {
    const body = (await createResponse.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      `Sell transaction failed (${createResponse.status()}): ${body?.error ?? "unknown"}`,
    );
  }
  const createBody = (await createResponse.json()) as {
    transaction?: { id?: string };
  };
  trackCreatedTransaction(createBody, options.symbol.toUpperCase());
}

export function fleetRowLocator(
  page: Page,
  symbol: string,
  accountId?: string,
) {
  const normalized = symbol.toUpperCase();
  if (accountId) {
    const rowKey = `${accountId}:${normalized}`;
    return page
      .locator(`[data-fleet-row="${rowKey}"]`)
      .filter({ visible: true })
      .first();
  }
  return page
    .locator(`[data-fleet-row$=":${normalized}"]`)
    .filter({ visible: true })
    .first();
}

/** Waits until fleet has loaded (holdings table or empty-state card). */
export async function waitForFleetReady(page: Page) {
  const heading = page.getByRole("heading", { name: "Holdings" });
  const crashed = page.getByRole("heading", { name: "Something went wrong" });
  // A transient server render error replaces the page. One reload recovers.
  await expect(async () => {
    if (await crashed.isVisible().catch(() => false)) {
      await page.reload({ waitUntil: "domcontentloaded" });
    }
    await expect(heading).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  // Book line mounts when positions exist. Empty fleet keeps the empty heading.
  await expect(
    page
      .getByTestId("fleet-book-line")
      .or(page.getByRole("heading", { name: "No portfolio positions yet" }))
      .filter({ visible: true })
      .first(),
  ).toBeVisible({ timeout: 30_000 });
}

export async function filterFleetBySymbol(page: Page, symbol: string) {
  await fillFleetSearch(page, symbol);
  await expect(
    page
      .locator(`[data-fleet-row$=":${symbol.toUpperCase()}"]`)
      .filter({ visible: true })
      .first(),
  ).toBeVisible({
    timeout: 30_000,
  });
}

/** Visible sheet label — avoid /Position detail/i (matches sr-only close control). */
export function fleetPositionDetailHeading(dialog: Locator) {
  return dialog.getByText("Position detail", { exact: true });
}

/** Clicks a fleet row and waits for the position detail sheet. */
export async function openFleetPositionDetail(
  page: Page,
  symbol: string,
  accountId?: string,
) {
  await filterFleetBySymbol(page, symbol);

  let sheet: Locator | undefined;
  await expect(async () => {
    const row = fleetRowLocator(page, symbol, accountId);
    await expect(row).toBeVisible({ timeout: 5_000 });
    const dialog = captainSheet(page);
    const sheetOpen = await fleetPositionDetailHeading(dialog)
      .isVisible()
      .catch(() => false);
    if (!sheetOpen) {
      // Feed-status clicks open the listing sheet; dismiss overlays and hit the row.
      await page.keyboard.press("Escape");
      await row.click({ force: true, timeout: 5_000 });
    }
    await expect(fleetPositionDetailHeading(dialog)).toBeVisible({
      timeout: 10_000,
    });
    await expect(dialog.getByTestId("fleet-position-details")).toBeVisible({
      timeout: 10_000,
    });
    sheet = dialog;
  }).toPass({ timeout: 60_000 });

  return sheet as Locator;
}

/**
 * Name-column control — opens the position sheet and focuses the display name.
 * The folded Name cell renders this button only when the company name differs from the ticker.
 */
export async function openFleetMetadataViaNameColumn(
  page: Page,
  symbol: string,
): Promise<Locator> {
  await filterFleetBySymbol(page, symbol);
  const row = fleetRowLocator(page, symbol);
  await expect(row).toBeVisible({ timeout: 30_000 });
  const nickname = captainSheet(page).getByLabel(/^(Nickname|Anzeigename)$/i);
  await expect(async () => {
    if (await nickname.isVisible().catch(() => false)) return;
    await page.keyboard.press("Escape");
    await dispatchDomClick(
      row.getByRole("button", {
        name: new RegExp(
          `(?:Edit nickname for|Anzeigename für) ${symbol}`,
          "i",
        ),
      }),
    );
    await expect(nickname).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 45_000 });
  return captainSheet(page);
}

export async function fillFleetSearch(page: Page, symbol: string) {
  // Desktop + mobile toolbars both mount #fleet-search — use the visible one.
  const search = page
    .locator("#fleet-search")
    .filter({ visible: true })
    .first();
  if (!(await search.isVisible().catch(() => false))) {
    await page
      .getByRole("button", { name: /^Filters/i })
      .filter({ visible: true })
      .first()
      .click();
    await expect(
      page.locator("#fleet-search").filter({ visible: true }).first(),
    ).toBeVisible({ timeout: 10_000 });
  }
  await page
    .locator("#fleet-search")
    .filter({ visible: true })
    .first()
    .fill(symbol);
}

/** Asserts a symbol row is absent (handles empty fleet with no search box). */
export async function expectFleetSymbolAbsent(
  page: Page,
  symbol: string,
  accountId?: string,
) {
  const normalized = symbol.toUpperCase();

  // Prefer API truth (uncached holdings; rebuild only if projection lags).
  await expect(async () => {
    const res = await page.request.get("/api/fleet/holdings");
    expect(res.ok()).toBe(true);
    const body = (await res.json()) as {
      rows?: Array<{ symbol: string; accountId?: string; quantity?: number }>;
    };
    const stillHeld = (body.rows ?? []).some((row) => {
      if (row.symbol.toUpperCase() !== normalized) return false;
      if (accountId && row.accountId && row.accountId !== accountId) {
        return false;
      }
      return (row.quantity ?? 0) > 1e-9;
    });
    if (stillHeld) {
      const rebuild = await page.request.post("/api/fleet/rebuild", {
        data: { backfill: false, dryRun: false },
      });
      expect(rebuild.ok()).toBe(true);
    }
    expect(stillHeld).toBe(false);
  }).toPass({ timeout: 45_000 });

  await gotoCaptain(page, "/fleet");
  await waitForFleetReady(page);
  // Client mount refresh heals any residual SWR; poll until row is gone.
  await expect(async () => {
    const search = page
      .locator("#fleet-search")
      .filter({ visible: true })
      .first();
    if (await search.isVisible().catch(() => false)) {
      await search.fill(symbol);
    }
    await expect(fleetRowLocator(page, symbol, accountId)).toHaveCount(0, {
      timeout: 3_000,
    });
  }).toPass({ timeout: 45_000 });
}

export async function filterLogbookBySymbol(page: Page, symbol: string) {
  await waitForLogbookPopulated(page);
  const search = logbookSearchInput(page).first();
  const listRequest = page.waitForResponse(
    (response) =>
      response.url().includes("/api/logbook/transactions") && response.ok(),
    { timeout: 30_000 },
  );
  await search.fill(symbol);
  await listRequest.catch(() => undefined);
  const row = page
    .locator(`tr[aria-label*="Edit ${symbol}"]`)
    .or(page.locator(`[aria-label*="Edit ${symbol} transaction"]`))
    .first();
  await expect(row).toBeVisible({ timeout: 30_000 });
}

export async function openLogbookTransactionEdit(page: Page, symbol: string) {
  await filterLogbookBySymbol(page, symbol);
  // Close any leftover create sheet so the row is clickable.
  await dismissCreateTradeSheet(page).catch(() => undefined);
  await expect(async () => {
    const openSheet = tradeSheet(page);
    if (await openSheet.isVisible().catch(() => false)) {
      const isEdit = await openSheet
        .getByRole("heading", { name: /Edit transaction/i })
        .isVisible()
        .catch(() => false);
      if (isEdit) {
        await expectLogbookEditSheet(page, symbol);
        return;
      }
      await dismissCreateTradeSheet(page).catch(() => undefined);
    }
    const row = page
      .locator(`tr[aria-label*="Edit ${symbol}"]`)
      .or(page.locator(`[aria-label*="Edit ${symbol} transaction"]`))
      .first();
    await expect(row).toBeVisible({ timeout: 5_000 });
    await row.click({ timeout: 5_000, force: true });
    await expectLogbookEditSheet(page, symbol);
  }).toPass({ timeout: 60_000 });
}

/** Saves the open logbook edit sheet and waits for PATCH to complete. */
export async function submitLogbookEdit(page: Page) {
  await expect(async () => {
    const patchDone = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().includes("/api/logbook/transactions") &&
        response.ok(),
      { timeout: 15_000 },
    );
    const submit = logbookSubmitButton(page);
    try {
      await submit.click({ timeout: 5_000 });
    } catch {
      await submit.evaluate((el) => {
        if (el instanceof HTMLElement) el.click();
      });
    }
    const response = await patchDone;
    expect(response.ok()).toBe(true);
  }).toPass({ timeout: 60_000 });
}

/**
 * Opens the live-feed sheet from the logbook table ticker/feed controls.
 * Table mode uses aria-labels like “Fix Price listing for AAPL” / “Configure Price listing…”.
 */
export async function openLogbookFeedSheetFromEditStrip(
  page: Page,
  symbol?: string,
) {
  // Ensure create/edit trade sheet is not covering the table.
  await dismissCreateTradeSheet(page).catch(() => undefined);
  const openEdit = page.getByTestId(LOGBOOK_E2E.tradeSheet);
  if (await openEdit.isVisible().catch(() => false)) {
    await openEdit
      .getByRole("button", { name: /Cancel|Close/i })
      .click()
      .catch(() => undefined);
    await expect(openEdit)
      .toHaveCount(0, { timeout: 15_000 })
      .catch(() => undefined);
  }

  const main = captainMain(page);
  const symbolPart = symbol
    ? symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    : ".+";
  const feedButton = main
    .getByRole("button", {
      name: new RegExp(
        `Fix Price listing for ${symbolPart}|Configure Price listing for ${symbolPart}|Kurs-Listing für ${symbolPart}|Fix live feed for ${symbolPart}|Configure live feed for ${symbolPart}|Fix listing|Fix feed|^Edit$`,
        "i",
      ),
    })
    .first();
  await expect(feedButton).toBeVisible({ timeout: 30_000 });
  await feedButton.click();
  await expect(
    page.getByRole("button", {
      name: /Save listing|Save feed|Listing speichern/i,
    }),
  ).toBeVisible({
    timeout: 30_000,
  });
}

/** Upserts an instrument without quote verification (unresolved / stale feed). */
export async function upsertInstrumentWithoutVerify(
  page: Page,
  symbol: string,
) {
  const response = await page.request.post("/api/instruments", {
    data: {
      symbol,
      assetClass: "us_equity",
      pricingTicker: symbol,
      verifyQuote: false,
    },
  });
  expect(response.ok()).toBe(true);
  trackE2eSymbol(symbol.toUpperCase());
}
