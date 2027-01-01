import path from "node:path";

import type { APIRequestContext, Page } from "@playwright/test";

import { budgetSpendHref } from "@/lib/captain/budget/budget-period-shared";

import { createAccountViaApi, deleteAccountViaApi } from "./helpers/accounts";
import {
  findBudgetInboxRow,
  purgeBudgetTransactionsByPayeePrefix,
} from "./helpers/budget-fixtures";
import { trackE2eSymbol } from "./helpers/cleanup";
import {
  filterLogbookBySymbol,
  fleetRowLocator,
  waitForFleetReady,
} from "./helpers/logbook";
import { gotoCaptain } from "./helpers/navigation";
import { captainMain, waitForSpendReady } from "./helpers/pages";
import { IMPORT_TEST_TIMEOUT } from "./helpers/timeouts";
import { expect, test } from "./test";

/**
 * Beta file-import smoke. Tagged `@import` so PR fast skips it.
 * Nightly (`e2e-scheduled.yml`) runs this file after the fast suite.
 * Synthetic fixtures only — no household bank data.
 */
const FIXTURE_DIR = path.join(process.cwd(), "lib/captain/import/fixtures");

const CAMT_PAYEE_PREFIX = "E2ECAMT";
const CAMT_YEAR = 2026;
const CAMT_MONTH = 1;

type BrokerSmoke = {
  file: string;
  symbol: string;
  quantity: number;
  costBasis: number;
  accountLabel: string;
};

const BROKER_SMOKES: BrokerSmoke[] = [
  {
    file: "file-import-smoke-generic.csv",
    symbol: "E2ECSV",
    quantity: 4,
    costBasis: 100,
    accountLabel: "E2E CSV",
  },
  {
    file: "file-import-smoke-etoro.csv",
    symbol: "E2EETR",
    quantity: 3,
    costBasis: 30,
    accountLabel: "E2E eToro",
  },
  {
    file: "file-import-smoke-ibkr.csv",
    symbol: "E2EIBK",
    quantity: 5,
    costBasis: 40,
    accountLabel: "E2E IBKR",
  },
];

function fixturePath(name: string): string {
  return path.join(FIXTURE_DIR, name);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function deleteLogbookSymbol(
  request: APIRequestContext,
  symbol: string,
): Promise<void> {
  const response = await request.get(
    `/api/logbook/transactions?query=${encodeURIComponent(symbol)}&pageSize=100`,
  );
  if (!response.ok()) return;
  const body = (await response.json()) as {
    rows?: Array<{ id: string; symbol: string }>;
  };
  for (const row of body.rows ?? []) {
    if (row.symbol.toUpperCase() !== symbol.toUpperCase()) continue;
    await request.delete(`/api/logbook/transactions/${row.id}`);
  }
}

async function keepActivityOnly(page: Page): Promise<void> {
  const holdings = page.locator("#import-sheet-holdings");
  if (
    (await holdings.count()) > 0 &&
    (await holdings.isEnabled()) &&
    (await holdings.isChecked())
  ) {
    await holdings.uncheck();
  }
}

async function mapTradesToAccount(
  page: Page,
  accountId: string,
): Promise<void> {
  const selects = page.locator('select[id^="import-tx-account-"]');
  await expect(selects.first()).toBeVisible();
  const count = await selects.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index++) {
    await selects.nth(index).selectOption(accountId);
  }
}

async function acknowledgeImportWarnings(page: Page): Promise<void> {
  const warnings = page.locator("#import-warnings-ack");
  if (await warnings.isVisible().catch(() => false)) {
    await warnings.check();
  }
}

type HoldingRow = {
  symbol?: string;
  accountId?: string;
  quantity?: number | string | null;
  costBasis?: number | string | null;
};

async function readHolding(
  page: Page,
  accountId: string,
  symbol: string,
): Promise<HoldingRow | null> {
  const response = await page.request.get("/api/fleet/holdings");
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as { rows?: HoldingRow[] };
  return (
    body.rows?.find(
      (row) => row.symbol === symbol && row.accountId === accountId,
    ) ?? null
  );
}

async function expectHoldingCost(
  page: Page,
  accountId: string,
  symbol: string,
  quantity: number,
  costBasis: number,
): Promise<void> {
  await expect(async () => {
    const row = await readHolding(page, accountId, symbol);
    expect(row, `${symbol} missing on ${accountId}`).toBeTruthy();
    expect(Number(row?.quantity)).toBeCloseTo(quantity, 4);
    expect(Number(row?.costBasis)).toBeCloseTo(costBasis, 2);
  }).toPass({ timeout: 30_000 });
}

async function commitBrokerImport(page: Page): Promise<void> {
  await acknowledgeImportWarnings(page);
  const submit = page.getByTestId("import-fleet-submit");
  await expect(submit).toBeEnabled({ timeout: 30_000 });
  const importDone = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes("/api/import") &&
      !response.url().includes("mode=preview"),
    { timeout: 180_000 },
  );
  await submit.click();
  const importResponse = await importDone;
  expect(
    importResponse.status(),
    `Import failed (${importResponse.status()}): ${await importResponse.text()}`,
  ).toBe(202);
  const importBody = (await importResponse.json()) as { jobId?: string };
  expect(importBody.jobId).toBeTruthy();
  // The wizard leaves for Activity as soon as the job completes, so the
  // success heading is not a stable signal.
  await waitForImportJob(page, importBody.jobId as string);
}

async function waitForImportJob(page: Page, jobId: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const jobResponse = await page.request.get(
      `/api/import?jobId=${encodeURIComponent(jobId)}`,
      { timeout: 15_000 },
    );
    if (jobResponse.ok()) {
      const job = (await jobResponse.json()) as {
        status?: string;
        error?: string | null;
      };
      if (job.status === "failed") {
        throw new Error(job.error ?? "Import job failed");
      }
      if (job.status === "completed") return;
    }
    await page.waitForTimeout(400);
  }
  throw new Error(`Import job ${jobId} did not complete`);
}

async function openBrokerConfirm(
  page: Page,
  file: string,
  accountId: string,
): Promise<void> {
  await gotoCaptain(page, "/import");
  await expect(page.getByRole("heading", { name: "Import" })).toBeVisible();
  const main = captainMain(page);
  const fileInput = main.getByTestId("fleet-import-file");
  await expect(fileInput).toBeAttached();
  await fileInput.evaluate((el) => {
    if (el instanceof HTMLInputElement) el.value = "";
  });
  const previewDone = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes("/api/import") &&
      response.url().includes("mode=preview"),
    { timeout: 120_000 },
  );
  await fileInput.setInputFiles(fixturePath(file));
  const previewResponse = await previewDone;
  expect(previewResponse.ok()).toBeTruthy();

  const mapping = page.getByText("Review mapping");
  const already = page.getByText(/already in the logbook/i);
  const accountSelect = page
    .locator('select[id^="import-tx-account-"]')
    .first();
  await expect(mapping.or(already).or(accountSelect)).toBeVisible({
    timeout: 20_000,
  });
  if (await mapping.isVisible()) {
    await keepActivityOnly(page);
    await page.getByRole("button", { name: /^Continue$/i }).click();
    await expect(already.or(accountSelect)).toBeVisible();
  }
  if (await already.isVisible()) return;
  await mapTradesToAccount(page, accountId);
}

async function showHoldingOnFleet(
  page: Page,
  symbol: string,
  accountId: string,
): Promise<void> {
  await gotoCaptain(page, "/fleet");
  await waitForFleetReady(page);
  const search = page
    .locator("#fleet-search")
    .filter({ visible: true })
    .first();
  await expect(search).toBeVisible();
  await search.fill(symbol);
  await expect(fleetRowLocator(page, symbol, accountId)).toBeVisible({
    timeout: 30_000,
  });
}

type BudgetSmokeRow = {
  id: string;
  payee: string;
  bankPayee?: string | null;
  amount: number | string;
  flow: string;
  accountId: string | null;
};

async function listCamtBookings(
  page: Page,
  accountId: string,
): Promise<BudgetSmokeRow[]> {
  const params = new URLSearchParams({
    year: String(CAMT_YEAR),
    search: CAMT_PAYEE_PREFIX,
    limit: "50",
  });
  const response = await page.request.get(
    `/api/budget/transactions?${params.toString()}`,
  );
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as { rows?: BudgetSmokeRow[] };
  return (body.rows ?? []).filter(
    (row) =>
      row.accountId === accountId &&
      `${row.payee} ${row.bankPayee ?? ""}`.includes(CAMT_PAYEE_PREFIX),
  );
}

function bankImportSheet(page: Page) {
  return page.locator(".captain-bank-import-sheet:visible").last();
}

async function chooseExistingCashAccount(
  page: Page,
  accountId: string,
): Promise<void> {
  const sheet = bankImportSheet(page);
  const select = sheet.locator("#bank-csv-import-account");
  const useExisting = sheet.getByRole("button", {
    name: "Use an existing account",
  });
  // Create-from-file is the default when the statement names a Giro.
  // A second hidden sheet makes an unscoped isVisible() throw and skip the click.
  await expect(useExisting.or(select)).toBeVisible();
  if (!(await select.isVisible())) {
    await useExisting.click();
  }
  await expect(select).toBeVisible();
  await select.selectOption(accountId);
}

async function turnOffStatementCash(page: Page): Promise<void> {
  const sheet = bankImportSheet(page);
  const cashSwitch = sheet.getByRole("switch", {
    name: "Update Holdings cash from statement closing balance",
  });
  if (!(await cashSwitch.isVisible().catch(() => false))) return;
  if (await cashSwitch.isChecked()) {
    await cashSwitch.click();
  }
  await expect(cashSwitch).not.toBeChecked();
}

async function uploadCamt(page: Page): Promise<void> {
  await gotoCaptain(page, "/import?mode=cash");
  // Streaming / soft nav can leave two captain shells in the DOM (see
  // e2e/helpers/pages.ts). Scope to the settled main so strict mode passes.
  const main = captainMain(page);
  await expect(main.getByTestId("import-mode-cash")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const fileInput = main.getByTestId("bank-import-file");
  await expect(fileInput).toBeAttached();
  await fileInput.setInputFiles(fixturePath("file-import-smoke-camt053.xml"));
  const sheet = bankImportSheet(page);
  await expect(sheet.getByText("E2ECAMT GROCER").first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(sheet.getByText("E2ECAMT SALARY").first()).toBeVisible();
}

test.describe("file import smoke", () => {
  for (const smoke of BROKER_SMOKES) {
    test(`${smoke.symbol} import is visible, and a second import adds nothing`, {
      tag: "@import",
    }, async ({ page }) => {
      test.setTimeout(IMPORT_TEST_TIMEOUT);
      const accountName = `${smoke.accountLabel} ${Date.now().toString().slice(-6)}`;
      trackE2eSymbol(smoke.symbol);
      await deleteLogbookSymbol(page.request, smoke.symbol);
      const accountId = await createAccountViaApi(page.request, {
        name: accountName,
        accountType: "bank_portfolio",
      });

      try {
        await openBrokerConfirm(page, smoke.file, accountId);
        const main = captainMain(page);
        await expect(
          main.getByText(smoke.symbol, { exact: true }).first(),
        ).toBeVisible();
        await expect(
          main.getByText(
            new RegExp(`1 new trade on ${escapeRegExp(accountName)}`),
          ),
        ).toBeVisible();
        await commitBrokerImport(page);

        await gotoCaptain(page, "/log");
        await filterLogbookBySymbol(page, smoke.symbol);
        await expectHoldingCost(
          page,
          accountId,
          smoke.symbol,
          smoke.quantity,
          smoke.costBasis,
        );
        await showHoldingOnFleet(page, smoke.symbol, accountId);

        await openBrokerConfirm(page, smoke.file, accountId);
        const already = captainMain(page).getByText(/already in the logbook/i);
        const noNew = captainMain(page).getByText(
          new RegExp(`No new trades on ${escapeRegExp(accountName)}`),
        );
        await expect(already.or(noNew)).toBeVisible();
        if (await noNew.isVisible()) {
          await expect(page.getByTestId("import-fleet-submit")).toBeDisabled();
        } else {
          await expect(page.getByTestId("import-fleet-submit")).toHaveCount(0);
        }
        await expectHoldingCost(
          page,
          accountId,
          smoke.symbol,
          smoke.quantity,
          smoke.costBasis,
        );
      } finally {
        await deleteLogbookSymbol(page.request, smoke.symbol);
        await deleteAccountViaApi(page.request, accountId);
      }
    });
  }

  test("CAMT.053 import is visible in Actuals, and a second import adds nothing", {
    tag: "@import",
  }, async ({ page }) => {
    test.setTimeout(IMPORT_TEST_TIMEOUT);
    const accountName = `E2E CAMT ${Date.now().toString().slice(-6)}`;
    await purgeBudgetTransactionsByPayeePrefix(
      page.request,
      CAMT_YEAR,
      CAMT_PAYEE_PREFIX,
    );
    const accountId = await createAccountViaApi(page.request, {
      name: accountName,
      accountType: "bank_cash",
    });

    try {
      await uploadCamt(page);
      await chooseExistingCashAccount(page, accountId);
      await turnOffStatementCash(page);
      const sheet = bankImportSheet(page);
      const impact = sheet.getByTestId("bank-import-impact");
      await expect(impact).toContainText("Will add 2", { timeout: 30_000 });

      const saveDone = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          response.url().includes("/api/budget/transactions") &&
          !response.url().includes("bulk-delete"),
        { timeout: 60_000 },
      );
      await sheet
        .getByRole("button", { name: "Save to Income & expenses" })
        .click();
      const saveResponse = await saveDone;
      expect(
        saveResponse.ok(),
        `CAMT save failed (${saveResponse.status()}): ${await saveResponse.text()}`,
      ).toBeTruthy();
      const saveBody = (await saveResponse.json()) as { created?: number };
      expect(saveBody.created).toBe(2);

      await expect(async () => {
        const booked = await listCamtBookings(page, accountId);
        expect(booked).toHaveLength(2);
        const expense = booked.find((row) => row.flow === "expense");
        const income = booked.find((row) => row.flow === "income");
        expect(Number(expense?.amount)).toBeCloseTo(12.5, 2);
        expect(Number(income?.amount)).toBeCloseTo(40, 2);
      }).toPass({ timeout: 20_000 });

      await gotoCaptain(
        page,
        `${budgetSpendHref(CAMT_YEAR, CAMT_MONTH)}&view=bookings`,
      );
      await waitForSpendReady(page);
      await findBudgetInboxRow(page, "E2ECAMT GROCER");
      await findBudgetInboxRow(page, "E2ECAMT SALARY");

      await uploadCamt(page);
      await chooseExistingCashAccount(page, accountId);
      await turnOffStatementCash(page);
      await expect(
        bankImportSheet(page).getByTestId("bank-import-impact"),
      ).toContainText("Nothing new", { timeout: 30_000 });
      await expect(
        bankImportSheet(page).getByRole("button", {
          name: "Save to Income & expenses",
        }),
      ).toBeDisabled();
      const again = await listCamtBookings(page, accountId);
      expect(again).toHaveLength(2);
      expect(
        again.reduce((sum, row) => sum + Number(row.amount), 0),
      ).toBeCloseTo(52.5, 2);
    } finally {
      await purgeBudgetTransactionsByPayeePrefix(
        page.request,
        CAMT_YEAR,
        CAMT_PAYEE_PREFIX,
      );
      await deleteAccountViaApi(page.request, accountId);
    }
  });
});
