import { ensureE2eCashAccountId } from "./helpers/budget-fixtures";
import { trackBudgetTransaction } from "./helpers/cleanup";
import { clickDialogAction, clickReact } from "./helpers/clicks";
import { gotoCaptain } from "./helpers/navigation";
import {
  captainMain,
  openBudgetForecastActionsMenu,
  startBudgetReconcileWatch,
  waitForBudgetReady,
} from "./helpers/pages";
import { captainSheet, clickSheetButton } from "./helpers/sheets";
import { expect, test } from "./test";

const INCOME_CATEGORY = "Salary — Full-time";
const INCOME_LABEL = /Salary.*Full-time|Gehalt.*Vollzeit/i;
const APPLY_FORECAST =
  /Apply to forecast|In den Jahresplan übernehmen|In Forecast übernehmen/i;
const SAVE_FORECAST = /^Save$|^Speichern$/i;
const FLOW_INCOME = /^Income$|^Einnahmen$/i;
const PLANNED_AMOUNT = 5_200;

async function seedIncomeTransaction(
  request: import("@playwright/test").APIRequestContext,
  year: number,
  month: number,
  day: string,
  payeePrefix: string,
) {
  const accountId = await ensureE2eCashAccountId(request);
  const incomeRes = await request.post("/api/budget/transactions", {
    data: {
      date: `${year}-${String(month).padStart(2, "0")}-${day}`,
      payee: `${payeePrefix} ${Date.now()}`,
      amount: PLANNED_AMOUNT,
      flow: "income",
      category: INCOME_CATEGORY,
      accountId,
    },
  });
  expect(incomeRes.ok()).toBeTruthy();
  const incomeBody = (await incomeRes.json()) as { row?: { id?: string } };
  if (incomeBody.row?.id) {
    trackBudgetTransaction(incomeBody.row.id);
  }
}

async function expectIncomeLineInForecast(
  page: import("@playwright/test").Page,
) {
  const forecast = captainMain(page).locator("#budget-year-forecast");
  await expect(async () => {
    await expect(
      forecast.getByRole("button", { name: INCOME_LABEL }).first(),
    ).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

test.describe("Budget income forecast visibility", () => {
  test("build plan from imported income shows salary in forecast table", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const year = new Date().getFullYear();

    await seedIncomeTransaction(
      request,
      year,
      1,
      "15",
      "E2E Build Plan Income",
    );

    const reconcileDone = startBudgetReconcileWatch(page);
    await gotoCaptain(page, `/budget?year=${year}`);
    await waitForBudgetReady(page);
    await reconcileDone;

    await openBudgetForecastActionsMenu(page);
    await clickReact(page.getByTestId("budget-forecast-build-plan"));

    const sheet = captainSheet(page);
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await expect(sheet.getByTestId("budget-draft-year")).toBeVisible();
    await expect(sheet.getByTestId("budget-draft-basis")).toContainText(
      /Based on|Grundlage/,
    );
    await clickSheetButton(sheet, APPLY_FORECAST);
    await expect(sheet).toBeHidden({ timeout: 30_000 });

    await expectIncomeLineInForecast(page);
  });

  test("manual income plan save on rollup bucket appears in forecast table", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = String(Math.min(28, now.getDate())).padStart(2, "0");

    await seedIncomeTransaction(request, year, month, day, "E2E Manual Income");

    const reconcileDone = startBudgetReconcileWatch(page);
    await gotoCaptain(page, `/budget?year=${year}`);
    await waitForBudgetReady(page);
    await reconcileDone;

    await openBudgetForecastActionsMenu(page);
    await clickReact(page.getByTestId("budget-forecast-add-line"));
    const sheet = captainSheet(page);
    await expect(sheet).toBeVisible({ timeout: 10_000 });

    await clickReact(sheet.getByRole("button", { name: FLOW_INCOME }));
    const monthSelect = sheet.locator('select[name="month"]');
    if (!(await monthSelect.isVisible().catch(() => false))) {
      await clickReact(sheet.getByText(/More options|Weitere Optionen/i));
      await expect(monthSelect).toBeVisible({ timeout: 5_000 });
    }
    await monthSelect.selectOption(String(month));
    await sheet.locator('input[name="planned"]').fill(String(PLANNED_AMOUNT));
    await clickSheetButton(sheet, SAVE_FORECAST);
    await expect(sheet).toBeHidden({ timeout: 30_000 });

    await expectIncomeLineInForecast(page);
  });

  test("build plan can target next year from this year's actuals", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const year = new Date().getFullYear();
    const nextYear = year + 1;

    await seedIncomeTransaction(
      request,
      year,
      1,
      "15",
      "E2E Build Plan Next Year",
    );

    const reconcileDone = startBudgetReconcileWatch(page);
    await gotoCaptain(page, `/budget?year=${year}`);
    await waitForBudgetReady(page);
    await reconcileDone;

    await openBudgetForecastActionsMenu(page);
    await clickReact(page.getByTestId("budget-forecast-build-plan"));

    const sheet = captainSheet(page);
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    const yearControl = sheet.getByTestId("budget-draft-year");
    await expect(yearControl).toBeVisible();
    await clickReact(yearControl.locator(`[data-segment="${nextYear}"]`));
    await expect(
      yearControl.locator(`[data-segment="${nextYear}"]`),
    ).toHaveAttribute("data-active", "true");
    await clickSheetButton(sheet, APPLY_FORECAST);
    await expect(sheet).toBeHidden({ timeout: 30_000 });

    await expect(page).toHaveURL(new RegExp(`year=${nextYear}`), {
      timeout: 15_000,
    });
    await expectIncomeLineInForecast(page);

    await openBudgetForecastActionsMenu(page);
    await clickReact(page.getByTestId("budget-forecast-clear-year"));
    await clickDialogAction(page.getByTestId("budget-clear-year-confirm"));
    await expect(
      page
        .locator("#budget-year-forecast")
        .getByText(/can become a plan for|entsteht ein Plan für/i),
    ).toBeVisible({ timeout: 15_000 });
  });
});
