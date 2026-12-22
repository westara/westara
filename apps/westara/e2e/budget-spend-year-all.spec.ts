import {
  createTrackedBudgetTransaction,
  purgeBudgetTransactionsByPayeePrefix,
} from "./helpers/budget-fixtures";
import { gotoCaptain } from "./helpers/navigation";
import {
  captainMain,
  selectBudgetSpendMonth,
  waitForSpendReady,
} from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Actuals year-All period", () => {
  test("All month chip sets month=all and keeps year KPIs", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const year = new Date().getFullYear();
    const month = new Date().getMonth() + 1;

    await gotoCaptain(page, `/budget/spend?year=${year}&month=${month}`);
    await waitForSpendReady(page);

    const main = captainMain(page);
    const allChip = main.locator('[data-budget-period-month="all"]');
    await selectBudgetSpendMonth(page, "all", year);

    await expect(allChip).toHaveAttribute("aria-pressed", "true");
    const hero = main.getByTestId("spend-answer-hero");
    await expect(hero).toBeVisible({ timeout: 10_000 });
    await expect(main.getByTestId("page-period-scope")).toContainText(
      String(year),
    );
  });

  test("year transaction API pages with cursor without overlap", async ({
    page,
  }) => {
    // Isolated future year so only seeded rows appear in the year feed
    const year = 2099;
    const stamp = Date.now();
    const payeePrefix = "e2e-year-page-";
    const payees = [1, 2, 3].map((n) => `${payeePrefix}${stamp}-${n}`);

    // Prior runs left e2e-year-page-* rows; purge so limit=2 isolation holds.
    await purgeBudgetTransactionsByPayeePrefix(page.request, year, payeePrefix);

    // Distinct days so DESC order is stable across pages
    for (let i = 0; i < payees.length; i++) {
      const day = String(10 + i).padStart(2, "0");
      await createTrackedBudgetTransaction(page.request, {
        date: `${year}-06-${day}`,
        payee: payees[i],
        amount: 10 + i,
        flow: "expense",
        category: "Groceries",
      });
    }

    const firstRes = await page.request.get(
      `/api/budget/transactions?year=${year}&limit=2`,
    );
    expect(firstRes.ok()).toBeTruthy();
    const first = (await firstRes.json()) as {
      rows: Array<{ id: string; payee: string }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    expect(first.rows.length).toBe(2);
    expect(first.hasMore).toBe(true);
    expect(first.nextCursor).toBeTruthy();
    // Newest first: June 12, then June 11
    expect(first.rows.map((r) => r.payee)).toEqual([payees[2], payees[1]]);

    const cursor = first.nextCursor;
    expect(cursor).toBeTruthy();
    const secondRes = await page.request.get(
      `/api/budget/transactions?year=${year}&limit=2&cursor=${encodeURIComponent(cursor ?? "")}`,
    );
    expect(secondRes.ok()).toBeTruthy();
    const second = (await secondRes.json()) as {
      rows: Array<{ id: string; payee: string }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    expect(second.rows.map((r) => r.payee)).toEqual([payees[0]]);
    expect(second.hasMore).toBe(false);
    expect(second.nextCursor).toBeNull();

    const firstIds = new Set(first.rows.map((r) => r.id));
    for (const row of second.rows) {
      expect(firstIds.has(row.id)).toBe(false);
    }
  });

  test("year category filter returns older-month txs beyond newest-N page", async ({
    page,
  }) => {
    // Reproduces IST-vs-inbox gap: category actual can live in January while
    // Year-All only loads the newest 500 txs client-side without server filter.
    const year = 2098;
    const stamp = Date.now();
    const oldPayee = `e2e-cat-old-${stamp}`;
    const newPayee = `e2e-cat-new-${stamp}`;

    // Prior runs leave e2e-cat-* rows that can steal limit=1 unfiltered head.
    await purgeBudgetTransactionsByPayeePrefix(page.request, year, "e2e-cat-");

    await createTrackedBudgetTransaction(page.request, {
      date: `${year}-01-15`,
      payee: oldPayee,
      amount: 2022.35,
      flow: "income",
      category: "Asset Sale Proceeds",
    });

    // Newer filler in another category so unfiltered first page is "newer"
    await createTrackedBudgetTransaction(page.request, {
      date: `${year}-06-20`,
      payee: newPayee,
      amount: 12,
      flow: "expense",
      category: "Groceries",
    });

    const unfiltered = await page.request.get(
      `/api/budget/transactions?year=${year}&limit=1`,
    );
    expect(unfiltered.ok()).toBeTruthy();
    const unfilteredBody = (await unfiltered.json()) as {
      rows: Array<{ payee: string; category: string }>;
    };
    expect(unfilteredBody.rows[0]?.payee).toBe(newPayee);

    const filtered = await page.request.get(
      `/api/budget/transactions?year=${year}&category=${encodeURIComponent("Asset Sale Proceeds")}`,
    );
    expect(filtered.ok()).toBeTruthy();
    const filteredBody = (await filtered.json()) as {
      rows: Array<{ payee: string; category: string; amount: number }>;
      hasMore: boolean;
    };
    expect(filteredBody.rows.some((r) => r.payee === oldPayee)).toBe(true);
    expect(
      filteredBody.rows.every((r) => r.category === "Asset Sale Proceeds"),
    ).toBe(true);
    expect(filteredBody.rows.some((r) => r.payee === newPayee)).toBe(false);
  });
});
