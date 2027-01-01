import {
  budgetOutboxRuntimeResponse,
  budgetOutboxSyncPost,
  fillQuickLogMiniSheet,
  mockSovereignRuntime,
  openQuickLogMiniSheet,
  resetBudgetOutboxDb,
  setNavigatorOnline,
  waitForBudgetOutboxOptIn,
} from "./helpers/budget-outbox";
import { clickReact } from "./helpers/clicks";
import { gotoCaptain } from "./helpers/navigation";
import { waitForSpendReady } from "./helpers/pages";
import { captainSheet, clickSheetButton } from "./helpers/sheets";
import { expect, test } from "./test";

const TX_YEAR = 2026;
const TX_MONTH = 7;
const CATEGORY = "Groceries";

function budgetFormDefaultDate(year: number, month: number): string {
  const day = String(Math.min(28, new Date().getDate())).padStart(2, "0");
  return `${year}-${String(month).padStart(2, "0")}-${day}`;
}

const TX_DATE = budgetFormDefaultDate(TX_YEAR, TX_MONTH);

type BudgetEntry = {
  year: number;
  month: number;
  category: string;
  flow: string;
  entryKind: string;
  actual: number;
  notes: string | null;
};

function rollupActualForCategory(
  entries: BudgetEntry[],
  year: number,
  month: number,
  category: string,
): number {
  const rollup = entries.find(
    (entry) =>
      entry.year === year &&
      entry.month === month &&
      entry.category === category &&
      entry.flow === "expense" &&
      entry.entryKind === "variable" &&
      entry.notes === "Auto-rollup from transactions",
  );
  return rollup?.actual ?? 0;
}

test.describe("budget outbox offline flush", () => {
  test("offline create syncs and rolls up when back online", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const payeeToken = `e2eoffline${Date.now()}`;
    const amount = 41.5;

    const entriesBeforeRes = await request.get("/api/budget/entries");
    expect(entriesBeforeRes.ok()).toBeTruthy();
    const entriesBefore = (await entriesBeforeRes.json()) as {
      rows?: BudgetEntry[];
    };
    const rollupBefore = rollupActualForCategory(
      entriesBefore.rows ?? [],
      TX_YEAR,
      TX_MONTH,
      CATEGORY,
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    await mockSovereignRuntime(page);
    await gotoCaptain(
      page,
      `/budget/spend?year=${TX_YEAR}&month=${TX_MONTH}&view=bookings`,
    );
    await waitForSpendReady(page);
    await resetBudgetOutboxDb(page);
    await waitForSpendReady(page);
    await waitForBudgetOutboxOptIn(page);

    await expect(
      page.getByTestId("budget-spend-options-menu").last(),
    ).toBeVisible({
      timeout: 15_000,
    });

    await budgetOutboxRuntimeResponse(page).catch(() => undefined);
    await openQuickLogMiniSheet(page);
    const createSheet = captainSheet(page);
    const moreInfo = createSheet.getByText(
      /More information|Weitere Informationen/i,
    );
    if (await moreInfo.isVisible().catch(() => false)) {
      await clickReact(moreInfo);
    }
    await expect(createSheet.getByTestId("budget-tx-account")).toBeVisible({
      timeout: 10_000,
    });
    await fillQuickLogMiniSheet(page, {
      amount: "41,50",
      payee: payeeToken,
      category: CATEGORY,
    });

    await setNavigatorOnline(page, false, { dispatchEvent: false });
    const sheet = captainSheet(page);
    await clickSheetButton(sheet, /^Save$|^Save transaction$|^Speichern$/);
    await expect(sheet).not.toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Queued booking")).toBeVisible({
      timeout: 10_000,
    });

    await expect(async () => {
      const txRes = await request.get(
        `/api/budget/transactions?year=${TX_YEAR}&month=${TX_MONTH}`,
      );
      expect(txRes.ok()).toBeTruthy();
      const body = (await txRes.json()) as {
        rows?: Array<{ payee: string }>;
      };
      expect(
        body.rows?.some((item) => item.payee.includes(payeeToken)),
      ).toBeFalsy();
    }).toPass({ timeout: 10_000 });

    const syncPost = budgetOutboxSyncPost(page);
    await setNavigatorOnline(page, true, { dispatchEvent: true });
    await syncPost.catch(() => undefined);

    let syncedId: string | undefined;
    await expect(async () => {
      const txRes = await request.get(
        `/api/budget/transactions?year=${TX_YEAR}&month=${TX_MONTH}`,
      );
      expect(txRes.ok()).toBeTruthy();
      const body = (await txRes.json()) as {
        rows?: Array<{
          id: string;
          payee: string;
          date: string;
          amount: number;
        }>;
      };
      const row = body.rows?.find((item) => item.payee.includes(payeeToken));
      expect(row).toBeTruthy();
      expect(row?.id).not.toMatch(/^temp-/);
      expect(row?.date).toBe(TX_DATE);
      expect(row?.amount).toBeCloseTo(amount, 2);
      syncedId = row?.id;
    }).toPass({ timeout: 40_000 });

    const entriesAfterRes = await request.get("/api/budget/entries");
    expect(entriesAfterRes.ok()).toBeTruthy();
    const entriesAfter = (await entriesAfterRes.json()) as {
      rows?: BudgetEntry[];
    };
    const rollupAfter = rollupActualForCategory(
      entriesAfter.rows ?? [],
      TX_YEAR,
      TX_MONTH,
      CATEGORY,
    );
    expect(rollupAfter - rollupBefore).toBeCloseTo(amount, 2);

    if (syncedId) {
      await request.delete(`/api/budget/transactions/${syncedId}`);
    }
  });
});
