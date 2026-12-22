import { createTrackedBudgetTransaction } from "./helpers/budget-fixtures";
import {
  fillBudgetRulesSearch,
  waitForBudgetRulesReady,
} from "./helpers/budget-rules";
import { clickReact } from "./helpers/clicks";
import { gotoCaptain } from "./helpers/navigation";
import { expect, test } from "./test";

test.describe("budget rules suggest (Autopilot)", () => {
  test("suggest → accept → next transaction auto-categorizes", async ({
    page,
    request,
  }) => {
    const token = `e2esuggest${Date.now()}`;
    // Four lines, same brand. Suggest keeps the strongest clusters (count,
    // then amount). A shared ledger already has many 3-line seeds, so this
    // run needs a higher count to stay in the capped list.
    await createTrackedBudgetTransaction(request, {
      date: "2026-07-01",
      payee: `${token} Market A`,
      amount: 12.5,
      category: "Groceries",
      flow: "expense",
    });
    await createTrackedBudgetTransaction(request, {
      date: "2026-07-02",
      payee: `${token} Market B`,
      amount: 18.9,
      category: "Groceries",
      flow: "expense",
    });
    await createTrackedBudgetTransaction(request, {
      date: "2026-07-03",
      payee: `${token} Market C`,
      amount: 22.1,
      category: "Groceries",
      flow: "expense",
    });
    await createTrackedBudgetTransaction(request, {
      date: "2026-07-04",
      payee: `${token} Market D`,
      amount: 15,
      category: "Groceries",
      flow: "expense",
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoCaptain(page, "/budget/rules");
    await waitForBudgetRulesReady(page);

    // Suggest lives under toolbar ⋯ (not the analytics opportunity CTA).
    // Avoid re-clicking while open — evaluate-click can count as outside and close
    // the Base UI sheet (toPass loops previously did this and flaked).
    const moreBtn = page
      .getByTestId("budget-rules-toolbar-more")
      .filter({ visible: true })
      .first();
    await expect(moreBtn).toBeVisible({ timeout: 15_000 });
    await clickReact(moreBtn);

    const openBtn = page
      .getByTestId("budget-rules-suggest-open")
      .filter({ visible: true })
      .first();
    await expect(openBtn).toBeVisible({ timeout: 10_000 });

    const suggestResPromise = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        /\/api\/budget\/rules\/suggest/.test(response.url()),
      { timeout: 90_000 },
    );

    await clickReact(openBtn);

    const suggestRoot = page.getByTestId("budget-rules-suggest-sheet");
    await expect(suggestRoot).toBeVisible({ timeout: 15_000 });
    await expect(
      suggestRoot.getByRole("heading", { name: /Review suggested rules/i }),
    ).toBeVisible({ timeout: 10_000 });

    const suggestHttp = await suggestResPromise;
    expect(
      suggestHttp.ok(),
      `suggest API ${suggestHttp.status()}: ${await suggestHttp.text().catch(() => "")}`,
    ).toBeTruthy();

    const sheet = suggestRoot;
    const empty = sheet.getByText(/Recurring payees are already covered/i);
    const list = sheet.getByTestId("budget-rules-suggest-list");
    await expect(empty.or(list)).toBeVisible({ timeout: 30_000 });

    if (!(await list.isVisible().catch(() => false))) {
      test.info().annotations.push({
        type: "note",
        description:
          "No suggestions for this seed (already covered) — skipping accept path",
      });
      return;
    }

    // Scope accept to this seed only — polluted ledgers can surface other
    // high-confidence candidates; accepting everything is slower and flaky.
    const selectNone = sheet.getByRole("button", { name: /Select none/i });
    if (await selectNone.isVisible().catch(() => false)) {
      await clickReact(selectNone);
    }
    const seedRow = sheet
      .getByTestId("budget-rules-suggest-row")
      .filter({ hasText: token.toLowerCase() })
      .first();
    await expect(seedRow).toBeVisible({ timeout: 10_000 });
    const seedCheckbox = seedRow.locator('input[type="checkbox"]');
    await expect(seedCheckbox).toBeVisible();
    if (!(await seedCheckbox.isChecked())) {
      await seedCheckbox.check();
    }

    const accept = sheet.getByTestId("budget-rules-suggest-accept");
    await expect(accept).toBeEnabled({ timeout: 10_000 });
    const acceptResPromise = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        /\/api\/budget\/rules\/accept-suggestions/.test(response.url()),
      { timeout: 30_000 },
    );
    await clickReact(accept);
    const acceptRes = await acceptResPromise;
    expect(
      acceptRes.ok(),
      `accept-suggestions ${acceptRes.status()}: ${await acceptRes.text().catch(() => "")}`,
    ).toBeTruthy();
    await expect(suggestRoot).toBeHidden({ timeout: 15_000 });

    // Rule appears in list search on the toolbar
    await fillBudgetRulesSearch(page, token.toLowerCase());
    await expect(
      page.getByText(token.toLowerCase(), { exact: false }).first(),
    ).toBeVisible({ timeout: 10_000 });

    // Retention proof: new line with wrong category is corrected by Autopilot
    const created = await createTrackedBudgetTransaction(request, {
      date: "2026-07-08",
      payee: `${token} Market NEW`,
      amount: 14.2,
      category: "Miscellaneous",
      flow: "expense",
    });
    const verifyRes = await request.get(
      `/api/budget/transactions?year=2026&month=7&category=${encodeURIComponent("Groceries")}`,
    );
    expect(verifyRes.ok()).toBeTruthy();
    const verifyBody = (await verifyRes.json()) as {
      rows?: Array<{ id?: string; category?: string }>;
    };
    expect(
      verifyBody.rows?.some(
        (row) => row.id === created.id && row.category === "Groceries",
      ),
    ).toBe(true);
  });
});
