import {
  createTrackedBudgetTransaction,
  openBudgetInboxRow,
} from "./helpers/budget-fixtures";
import {
  conflictFieldLocator,
  expectConflictSheet,
  mockSovereignRuntime,
  setNavigatorOnline,
  waitForBudgetOutboxOptIn,
} from "./helpers/budget-outbox";
import { clickReact } from "./helpers/clicks";
import { gotoCaptain } from "./helpers/navigation";
import { waitForSpendReady } from "./helpers/pages";
import { expect, test } from "./test";

const TX_YEAR = 2026;
const TX_MONTH = 7;
const TX_DATE = "2026-07-09";
const CATEGORY = "Groceries";

test.describe("budget outbox conflict merge", () => {
  test("offline patch surfaces field diff and discard keeps server version", async ({
    page,
    request,
  }) => {
    const payeeToken = `e2econflict${Date.now()}`;
    const localPayee = `${payeeToken} local`;
    const serverAmount = 42;
    const localAmount = "47,50";

    const { id: txId } = await createTrackedBudgetTransaction(request, {
      date: TX_DATE,
      payee: payeeToken,
      amount: serverAmount,
      category: CATEGORY,
      flow: "expense",
    });

    let patchAttempts = 0;
    await page.route(`**/api/budget/transactions/${txId}`, async (route) => {
      if (route.request().method() === "PATCH") {
        patchAttempts += 1;
        if (patchAttempts === 1) {
          await route.fulfill({
            status: 404,
            contentType: "application/json",
            body: JSON.stringify({ error: "Transaction not found" }),
          });
          return;
        }
      }
      await route.continue();
    });

    await mockSovereignRuntime(page);
    await gotoCaptain(
      page,
      `/budget/spend?year=${TX_YEAR}&month=${TX_MONTH}&view=bookings`,
    );
    await waitForSpendReady(page);
    await waitForBudgetOutboxOptIn(page);

    const editSheet = await openBudgetInboxRow(page, payeeToken);

    await setNavigatorOnline(page, false);
    await editSheet.getByTestId("budget-tx-payee").fill(localPayee);
    await editSheet.getByLabel(/Amount/i).fill(localAmount);
    // Offline toast can cover the sheet footer — use DOM click fallback.
    await clickReact(editSheet.getByRole("button", { name: "Save changes" }));
    await expect(editSheet).not.toBeVisible({ timeout: 15_000 });
    // Toast can race under concurrent notifications; either signal proves the
    // offline write landed. Assert separately — `.or()` fails strict mode when
    // both the toast and the inbox row are present at once.
    await expect
      .poll(
        async () => {
          const toastVisible = await page
            .getByText(/Queued update/i)
            .isVisible()
            .catch(() => false);
          const payeeVisible = await page
            .getByText(localPayee, { exact: true })
            .first()
            .isVisible()
            .catch(() => false);
          return toastVisible || payeeVisible;
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    await setNavigatorOnline(page, true);

    const conflictSheet = await expectConflictSheet(page);
    await expect(
      conflictFieldLocator(conflictSheet, "Your device", "Payee"),
    ).toContainText(localPayee);
    await expect(
      conflictFieldLocator(conflictSheet, "Server", "Payee"),
    ).toContainText(payeeToken);
    await expect(
      conflictFieldLocator(conflictSheet, "Your device", "Amount"),
    ).toContainText(/47[,.]50/);
    await expect(
      conflictFieldLocator(conflictSheet, "Server", "Amount"),
    ).toContainText(/42[,.]00/);

    await page.keyboard.press("Escape");
    await expect(
      conflictSheet.getByRole("heading", { name: "Sync needs your help" }),
    ).toBeVisible();

    await conflictSheet
      .getByRole("button", { name: "Use server version" })
      .click();
    await expect(page.getByText(/Kept server version/i)).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      conflictSheet.getByRole("heading", { name: "Sync needs your help" }),
    ).not.toBeVisible({ timeout: 10_000 });

    const txRes = await request.get(
      `/api/budget/transactions?year=${TX_YEAR}&month=${TX_MONTH}`,
    );
    expect(txRes.ok()).toBeTruthy();
    const txBody = (await txRes.json()) as {
      rows?: Array<{ id: string; payee: string; amount: number }>;
    };
    const serverRow = txBody.rows?.find((item) => item.id === txId);
    expect(serverRow?.payee).toBe(payeeToken);
    expect(serverRow?.amount).toBeCloseTo(serverAmount, 2);
  });

  test("retry sync applies queued patch after conflict", async ({
    page,
    request,
  }) => {
    const payeeToken = `e2eretry${Date.now()}`;
    const localPayee = `${payeeToken} retry`;
    const serverAmount = 33;
    const localAmount = "38,25";

    const { id: txId } = await createTrackedBudgetTransaction(request, {
      date: TX_DATE,
      payee: payeeToken,
      amount: serverAmount,
      category: CATEGORY,
      flow: "expense",
    });

    let patchAttempts = 0;
    await page.route(`**/api/budget/transactions/${txId}`, async (route) => {
      if (route.request().method() === "PATCH") {
        patchAttempts += 1;
        if (patchAttempts === 1) {
          await route.fulfill({
            status: 404,
            contentType: "application/json",
            body: JSON.stringify({ error: "Transaction not found" }),
          });
          return;
        }
      }
      await route.continue();
    });

    await mockSovereignRuntime(page);
    await gotoCaptain(
      page,
      `/budget/spend?year=${TX_YEAR}&month=${TX_MONTH}&view=bookings`,
    );
    await waitForSpendReady(page);
    await waitForBudgetOutboxOptIn(page);

    const editSheet = await openBudgetInboxRow(page, payeeToken);

    await setNavigatorOnline(page, false);
    await editSheet.getByTestId("budget-tx-payee").fill(localPayee);
    await editSheet.getByLabel(/Amount/i).fill(localAmount);
    await clickReact(editSheet.getByRole("button", { name: "Save changes" }));
    await expect(editSheet).not.toBeVisible({ timeout: 15_000 });

    await setNavigatorOnline(page, true);

    const conflictSheet = await expectConflictSheet(page);
    await clickReact(
      conflictSheet.getByRole("button", { name: "Keep mine (retry sync)" }),
    );
    await expect(page.getByText(/Your edit synced/i)).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      conflictSheet.getByRole("heading", { name: "Sync needs your help" }),
    ).not.toBeVisible({ timeout: 10_000 });

    await expect(async () => {
      const txRes = await request.get(
        `/api/budget/transactions?year=${TX_YEAR}&month=${TX_MONTH}`,
      );
      expect(txRes.ok()).toBeTruthy();
      const txBody = (await txRes.json()) as {
        rows?: Array<{ id: string; payee: string; amount: number }>;
      };
      const serverRow = txBody.rows?.find((item) => item.id === txId);
      expect(serverRow?.payee).toBe(localPayee);
      expect(serverRow?.amount).toBeCloseTo(38.25, 2);
    }).toPass({ timeout: 20_000 });
  });
});
