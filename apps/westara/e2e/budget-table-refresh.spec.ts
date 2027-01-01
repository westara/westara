import {
  createTrackedBudgetTransaction,
  deleteBudgetInboxRow,
  findBudgetInboxRow,
  openBudgetInboxRow,
} from "./helpers/budget-fixtures";
import { trackBudgetTransaction } from "./helpers/cleanup";
import { clickDialogAction, clickReact } from "./helpers/clicks";
import { gotoCaptain } from "./helpers/navigation";
import {
  captainMain,
  readBudgetSpendPeriod,
  waitForBudgetReady,
  waitForSpendReady,
} from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Budget table refresh after mutations", () => {
  test("forecast remove plan line updates the table", {
    tag: "@critical",
  }, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const year = new Date().getFullYear();
    const category = `E2E Refresh Forecast ${Date.now()}`;

    // Delete first for idempotency on re-runs / shared tenant
    await page.request
      .post("/api/budget/entries/delete-line", {
        data: {
          year,
          category,
          flow: "expense",
          entryKind: "fixed",
          recurrence: "monthly",
        },
      })
      .catch(() => {});

    const createRes = await page.request.post("/api/budget/entries", {
      data: {
        year,
        month: 1,
        category,
        flow: "expense",
        entryKind: "fixed",
        recurrence: "monthly",
        planned: 750,
      },
    });
    expect(createRes.ok()).toBeTruthy();

    await gotoCaptain(page, `/budget?year=${year}`);
    await waitForBudgetReady(page);

    const main = captainMain(page);
    const forecast = main.locator("#budget-year-forecast");
    await expect(
      forecast.getByRole("button", { name: new RegExp(category) }).first(),
    ).toBeVisible({
      timeout: 15_000,
    });

    // Prefer visible desktop trigger (mobile cards stay in DOM but hidden).
    // clickReact + menu slot wait matches budget-forecast-view reclassify flow.
    const moreBtn = main
      .getByRole("button", {
        name: new RegExp(`Actions for .*${category}`, "i"),
      })
      .filter({ visible: true })
      .first();
    await expect(moreBtn).toBeVisible({ timeout: 15_000 });
    await clickReact(moreBtn);

    const menu = page.locator('[data-slot="dropdown-menu-content"]').first();
    await expect(menu).toBeVisible({ timeout: 5_000 });
    await menu
      .getByRole("menuitem", {
        name: /Remove plan line|Planzeile entfernen/i,
      })
      .click();
    await clickDialogAction(
      page.getByRole("button", {
        name: /Remove plan line|Planzeile entfernen/i,
      }),
    );

    await expect(async () => {
      await expect(
        forecast.getByRole("button", { name: new RegExp(category) }),
      ).toHaveCount(0);
    }).toPass({ timeout: 15_000 });
  });

  test("actuals delete transaction updates the inbox table", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const year = new Date().getFullYear();
    const month = new Date().getMonth() + 1;
    const day = String(Math.min(28, new Date().getDate())).padStart(2, "0");
    const date = `${year}-${String(month).padStart(2, "0")}-${day}`;
    const payee = `e2e-refresh-tx-${Date.now()}`;

    await createTrackedBudgetTransaction(page.request, {
      date,
      payee,
      amount: 23.5,
      flow: "expense",
      category: "Groceries",
    });

    await gotoCaptain(
      page,
      `/budget/spend?year=${year}&month=${month}&view=bookings`,
    );
    await waitForSpendReady(page);

    const inbox = captainMain(page).locator("#budget-transactions-inbox");
    await expect(
      inbox.getByRole("button", { name: /^(Account|Konto)$/ }),
    ).toBeVisible();
    await deleteBudgetInboxRow(page, payee);
    await clickDialogAction(page.getByRole("button", { name: /^Delete$/i }));

    // Search empty-state still quotes the payee — assert the row is gone.
    await expect(async () => {
      await expect(
        inbox.getByRole("row", { name: new RegExp(payee, "i") }),
      ).toHaveCount(0);
    }).toPass({ timeout: 15_000 });
  });

  test("actuals edit transaction updates the inbox row", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const year = new Date().getFullYear();
    const month = new Date().getMonth() + 1;
    const day = String(Math.min(28, new Date().getDate())).padStart(2, "0");
    const date = `${year}-${String(month).padStart(2, "0")}-${day}`;
    const payee = `e2e-edit-tx-${Date.now()}`;
    const updatedPayee = `${payee}-updated`;

    await createTrackedBudgetTransaction(page.request, {
      date,
      payee,
      amount: 18,
      flow: "expense",
      category: "Groceries",
    });

    await gotoCaptain(
      page,
      `/budget/spend?year=${year}&month=${month}&view=bookings`,
    );
    await waitForSpendReady(page);

    const sheet = await openBudgetInboxRow(page, payee);
    await expect(
      sheet.getByRole("heading", {
        name: /Edit booking|Edit actual|Edit transaction/i,
      }),
    ).toBeVisible({ timeout: 10_000 });
    await sheet.getByTestId("budget-tx-payee").fill(updatedPayee);
    await expect(sheet.getByTestId("budget-tx-payee")).toHaveValue(
      updatedPayee,
      { timeout: 5_000 },
    );
    await expect(sheet.getByTestId("budget-tx-account")).toHaveAttribute(
      "data-value",
      /\S+/,
      { timeout: 10_000 },
    );
    await clickReact(sheet.getByTestId("budget-tx-save"));
    await expect(sheet).not.toBeVisible({ timeout: 15_000 });

    await findBudgetInboxRow(page, updatedPayee);

    const { year: urlYear, month: urlMonth } =
      await readBudgetSpendPeriod(page);
    const txRes = await request.get(
      `/api/budget/transactions?year=${urlYear}&month=${urlMonth}`,
    );
    expect(txRes.ok()).toBeTruthy();
    const txData = (await txRes.json()) as {
      rows?: { payee: string }[];
    };
    expect(txData.rows?.some((r) => r.payee === updatedPayee)).toBe(true);
  });

  test("actuals duplicate adds a second booking dated today", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const pad = (n: number) => String(n).padStart(2, "0");
    const today = `${year}-${pad(month)}-${pad(now.getDate())}`;
    const original = `${year}-${pad(month)}-01`;
    const payee = `e2e-dup-tx-${Date.now()}`;

    await createTrackedBudgetTransaction(page.request, {
      date: original,
      payee,
      amount: 12.4,
      flow: "expense",
      category: "Groceries",
    });

    await gotoCaptain(
      page,
      `/budget/spend?year=${year}&month=${month}&view=bookings`,
    );
    await waitForSpendReady(page);

    const sheet = await openBudgetInboxRow(page, payee);
    await clickReact(sheet.getByTestId("budget-tx-duplicate"));
    await expect(
      sheet.getByRole("heading", {
        name: /Duplicate booking|Buchung duplizieren/i,
      }),
    ).toBeVisible({ timeout: 10_000 });
    // Focus stays in the form (the Duplicate button unmounts).
    await expect(
      sheet.getByRole("textbox", { name: /amount|betrag/i }).first(),
    ).toBeFocused({ timeout: 5_000 });
    await expect(sheet.getByTestId("budget-tx-account")).toHaveAttribute(
      "data-value",
      /\S+/,
      { timeout: 10_000 },
    );
    await clickReact(sheet.getByTestId("budget-tx-save"));
    await expect(sheet).not.toBeVisible({ timeout: 15_000 });

    await expect(async () => {
      const res = await request.get(
        `/api/budget/transactions?year=${year}&month=${month}`,
      );
      expect(res.ok()).toBeTruthy();
      const body = (await res.json()) as {
        rows?: { id: string; payee: string; date: string }[];
      };
      const rows = (body.rows ?? []).filter((r) => r.payee === payee);
      for (const row of rows) trackBudgetTransaction(row.id);
      expect(rows).toHaveLength(2);
      expect(rows.map((r) => r.date.slice(0, 10)).sort()).toEqual(
        [original, today].sort(),
      );
    }).toPass({ timeout: 15_000 });
  });
});
