import path from "node:path";

import { parseGermanNumberInput } from "@/lib/captain/core/number-input-shared";

import { trackYearEndAumYear } from "./helpers/cleanup";
import { ensureFleetAccount } from "./helpers/fleet";
import { uploadImportWorkbookPreview } from "./helpers/import-fleet";
import { logBuyViaApi } from "./helpers/logbook";
import { gotoCaptain } from "./helpers/navigation";
import {
  captainHasValuedFleet,
  captainMain,
  ensureValuedFleet,
  expectYearEndRowInApi,
  expectYearEndRowVisible,
  openYearEndSnapshotSheet,
  openYearEndUploadHistory,
  saveYearEndSnapshotSheet,
  uploadYearEndAumCsvPreview,
  waitForYearEndAumReady,
} from "./helpers/pages";
import { seedFleetFixtureIfNeeded } from "./helpers/seed-fleet";
import { IMPORT_TEST_TIMEOUT } from "./helpers/timeouts";
import { expect, test } from "./test";

const FIXTURE_JSON = path.join(
  process.cwd(),
  "fixtures",
  "Westara-Import-Template.json",
);

const WIZARD_EXISTING_YEAR = 2024;

async function seedYearEndRow(
  page: import("@playwright/test").Page,
  year: number,
) {
  const response = await page.request.patch("/api/reports/year-end-aum", {
    data: {
      year,
      asOfDate: `${year}-12-31`,
      totalAum: 32_500,
      stocksEur: null,
      btcEur: 28_000,
      cashEur: 4_500,
      taxRefundEur: null,
      btcWeightPct: null,
      notes: null,
    },
  });
  expect(response.ok()).toBeTruthy();
}

test.describe("Year-end AUM report", () => {
  test.beforeEach(async ({ page }) => {
    await ensureFleetAccount(page);
    await seedFleetFixtureIfNeeded(page.request);
  });

  test("snapshot CTA saves a year-end row when fleet data exists", async ({
    page,
  }) => {
    const snapshotYear = new Date().getFullYear();

    if (!(await captainHasValuedFleet(page))) {
      await logBuyViaApi(page);
    }
    await ensureValuedFleet(page);

    const deleteRes = await page.request.delete(
      `/api/reports/year-end-aum?year=${snapshotYear}`,
    );
    // Idempotent cleanup: fresh CI DB has no row for the current year (404).
    expect([200, 404]).toContain(deleteRes.status());
    await gotoCaptain(page, "/reports/aum");
    await waitForYearEndAumReady(page);

    const sheet = await openYearEndSnapshotSheet(page);

    const totalInput = sheet.locator("#year-end-aum");
    const totalValue = parseGermanNumberInput(await totalInput.inputValue());
    expect(totalValue).not.toBeNull();
    expect(totalValue).toBeGreaterThan(0);

    await saveYearEndSnapshotSheet(page, sheet);
    trackYearEndAumYear(snapshotYear);
    await expect(
      page.getByText(`${snapshotYear} year-end AUM confirmed`),
    ).toBeVisible({ timeout: 30_000 });

    await expectYearEndRowInApi(page, snapshotYear);
    await expectYearEndRowVisible(page, snapshotYear);
  });

  test("upload history sheet accepts CSV preview", async ({ page }) => {
    await gotoCaptain(page, "/reports/aum");
    await waitForYearEndAumReady(page);
    await openYearEndUploadHistory(page);

    const csv = `Year,Stocks,BTC,Cash,Tax Refund,Total AUM
2099,100,200,50,0,350`;

    const sheet = page.locator('[data-slot="sheet-content"]').filter({
      has: page.getByTestId("year-end-aum-import-file"),
    });
    const preview = await uploadYearEndAumCsvPreview(page, csv);
    expect(preview.rows[0]?.year).toBe(2099);

    // Soft navigations can remount the import panel — retry upload until UI catches up.
    await expect(async () => {
      const yearCell = sheet.getByRole("cell", { name: "2099" });
      if (await yearCell.isVisible()) return;
      await uploadYearEndAumCsvPreview(page, csv);
      await expect(yearCell).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 45_000 });

    await expect(sheet.getByText(/Preview · \d+ row/i).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      sheet.getByTestId("year-end-aum-example-download"),
    ).toBeVisible();
  });

  test("workbook wizard imports year-end snapshots with opt-in and overrides", {
    tag: "@import",
  }, async ({ page }) => {
    test.setTimeout(IMPORT_TEST_TIMEOUT);
    await seedYearEndRow(page, WIZARD_EXISTING_YEAR);

    // Content-driven selection: no scope toggle. Year-end appears when present.
    await gotoCaptain(page, "/import");
    await expect(page.getByRole("heading", { name: "Import" })).toBeVisible();

    await uploadImportWorkbookPreview(page, FIXTURE_JSON);
    await expect(page.getByTestId("import-year-end-aum-section")).toBeVisible();
    await expect(page.getByTestId("import-year-end-aum-count")).toHaveText(
      "4 snapshots",
    );
    await expect(page.getByText(/Preview · \d+ rows/i).first()).toBeVisible();

    const existingRow = page
      .getByRole("row")
      .filter({
        has: page.getByRole("cell", { name: String(WIZARD_EXISTING_YEAR) }),
      })
      .first();
    await expect(existingRow.getByText("Update")).toBeVisible();
    await expect(
      page
        .getByRole("row")
        .filter({ has: page.getByRole("cell", { name: "2022" }) }),
    ).toBeVisible();

    await page.locator("#import-year-end-aum-enabled").check();
    await existingRow.getByRole("button", { name: "Skip" }).click();

    // Keep Activity only — year-end is a separate opt-in. Drop advanced tabs so
    // this test is not blocked by budget/holdings side-effects on a shared E2E DB.
    const transactionsSheet = page.locator("#import-sheet-transactions");
    await expect(transactionsSheet).toBeVisible({ timeout: 30_000 });
    if (!(await transactionsSheet.isChecked())) {
      await transactionsSheet.check();
    }
    for (const key of [
      "accounts",
      "holdings",
      "budget",
      "aum",
      "closed",
      "dividends",
      "momentum",
    ] as const) {
      const sheet = page.locator(`#import-sheet-${key}`);
      if (
        (await sheet.count()) > 0 &&
        (await sheet.isEnabled()) &&
        (await sheet.isChecked())
      ) {
        await sheet.uncheck();
      }
    }

    await page.getByRole("button", { name: /Continue/i }).click();
    await expect(captainMain(page).getByText("Included").first()).toBeVisible();

    // Confirm gate: link Activity accounts when mapping UI is present.
    const txAccountSelect = page.locator('select[id^="import-tx-account-"]');
    if ((await txAccountSelect.count()) > 0) {
      await expect(txAccountSelect.first()).toBeVisible({ timeout: 15_000 });
      const firstSelect = txAccountSelect.first();
      if (!(await firstSelect.inputValue())) {
        const optionValues = await firstSelect
          .locator("option")
          .evaluateAll((options) =>
            options
              .map((option) => option.getAttribute("value") ?? "")
              .filter((value) => value.length > 0),
          );
        expect(optionValues.length).toBeGreaterThan(0);
        await firstSelect.selectOption(optionValues[0] ?? "");
      }
    }
    const warningsAck = page.locator("#import-warnings-ack");
    if (await warningsAck.isVisible().catch(() => false)) {
      await warningsAck.check();
    }

    const importSubmit = page.getByTestId("import-fleet-submit");
    await expect(importSubmit).toBeEnabled({ timeout: 60_000 });

    // Workbook activity may be all duplicates on a shared E2E ledger — the wizard
    // still allows year-end-only commit (POST …/year-end-aum/import/commit).
    // When activity is importable, portfolio job runs first then year-end.
    const yearEndCommit = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().includes("/api/reports/year-end-aum/import/commit"),
      { timeout: 180_000 },
    );
    await importSubmit.click();
    const yearEndResponse = await yearEndCommit;
    expect(
      yearEndResponse.ok(),
      `Year-end commit failed (${yearEndResponse.status()}): ${await yearEndResponse
        .text()
        .catch(() => "")}`,
    ).toBeTruthy();

    // Year-end upsert (and optional portfolio job) — assert via report API + page.
    await expect(async () => {
      await expectYearEndRowInApi(page, 2022);
      // 2024 was seeded then skipped via row override — still present from seed.
      await expectYearEndRowInApi(page, WIZARD_EXISTING_YEAR);
    }).toPass({ timeout: 60_000 });

    await gotoCaptain(page, "/reports/aum");
    await waitForYearEndAumReady(page);
    for (const year of [WIZARD_EXISTING_YEAR, 2022] as const) {
      await expectYearEndRowVisible(page, year);
    }
  });
});
