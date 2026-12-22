import { createTrackedBudgetTransaction } from "./helpers/budget-fixtures";
import {
  fillBudgetRulesSearch,
  waitForBudgetRulesReady,
} from "./helpers/budget-rules";
import { clickReact } from "./helpers/clicks";
import { gotoCaptain } from "./helpers/navigation";
import { captainMain } from "./helpers/pages";
import { captainSheet } from "./helpers/sheets";
import { expect, test } from "./test";

test.describe("budget rules test preview", () => {
  test("test preview shows recent matches for a new rule", async ({
    page,
    request,
  }) => {
    const payeeToken = `e2epreview${Date.now()}`;
    // Rule form defaults to Groceries — seed a different category so preview
    // shows a real mismatch and "Apply selected (N)" stays enabled.
    await createTrackedBudgetTransaction(request, {
      date: "2026-07-09",
      payee: `${payeeToken} Market`,
      amount: 19.5,
      category: "Miscellaneous",
      flow: "expense",
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoCaptain(page, "/budget/rules");
    await waitForBudgetRulesReady(page);

    const sheet = captainSheet(page);
    await expect(async () => {
      // Icon button: accessible name is newEntryAria ("Add payee rule")
      await clickReact(page.getByTestId("budget-rules-add"));
      await expect(
        sheet.getByRole("heading", { name: "New rule" }),
      ).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
    const payeeField = sheet.getByTestId("rule-payee");
    await expect(payeeField).toHaveValue("");
    await payeeField.fill(payeeToken);

    await expect(async () => {
      const saveRule = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          /\/api\/budget\/rules$/.test(response.url()) &&
          response.ok(),
        { timeout: 10_000 },
      );
      await sheet.locator("form").evaluate((form: HTMLFormElement) => {
        form.requestSubmit();
      });
      await saveRule;
    }).toPass({ timeout: 30_000 });
    await expect(sheet).not.toBeVisible({ timeout: 15_000 });

    // Search filter finds the new rule on the list toolbar
    await fillBudgetRulesSearch(page, payeeToken);
    await expect(
      page.getByText(payeeToken, { exact: true }).first(),
    ).toBeVisible({ timeout: 10_000 });

    await page
      .getByRole("button", {
        name: new RegExp(`Details for ${payeeToken}`, "i"),
      })
      .first()
      .click();
    await expect(
      captainMain(page).getByTestId("budget-rule-detail").first(),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      captainMain(page).getByText(`${payeeToken} Market`).first(),
    ).toBeVisible();

    // Checkbox apply path — mismatch pre-selected → "Apply selected (N)"
    await expect(
      page.getByRole("button", { name: /Apply selected \(\d+\)/i }).first(),
    ).toBeVisible();

    // Bulk apply lives under toolbar ⋯ (same pattern as Suggest)
    const moreBtn = page
      .getByTestId("budget-rules-toolbar-more")
      .filter({ visible: true })
      .first();
    await expect(moreBtn).toBeVisible({ timeout: 10_000 });
    await clickReact(moreBtn);
    const bulkOpen = page
      .getByTestId("budget-rules-bulk-apply-open")
      .filter({ visible: true })
      .first();
    await expect(bulkOpen).toBeVisible({ timeout: 10_000 });
    await clickReact(bulkOpen);
    await expect(
      page.getByRole("heading", { name: "Apply rules to history" }),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("recent match row opens booking details", async ({ page, request }) => {
    const payeeToken = `e2ematch${Date.now()}`;
    await createTrackedBudgetTransaction(request, {
      date: "2026-07-09",
      payee: `Purchase\nat ${payeeToken} eref:ABC123XYZ999888777`,
      amount: 42.5,
      category: "Groceries",
      flow: "expense",
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoCaptain(page, "/budget/rules");
    await waitForBudgetRulesReady(page);

    const sheet = captainSheet(page);
    await expect(async () => {
      await clickReact(page.getByTestId("budget-rules-add"));
      await expect(
        sheet.getByRole("heading", { name: "New rule" }),
      ).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
    const payeeField = sheet.getByTestId("rule-payee");
    await expect(payeeField).toHaveValue("");
    await payeeField.fill(payeeToken);

    await expect(async () => {
      const saveRule = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          /\/api\/budget\/rules$/.test(response.url()) &&
          response.ok(),
        { timeout: 10_000 },
      );
      await sheet.locator("form").evaluate((form: HTMLFormElement) => {
        form.requestSubmit();
      });
      await saveRule;
    }).toPass({ timeout: 30_000 });
    await expect(sheet).not.toBeVisible({ timeout: 15_000 });

    await fillBudgetRulesSearch(page, payeeToken);
    await expect(
      page.getByText(payeeToken, { exact: true }).first(),
    ).toBeVisible({ timeout: 10_000 });

    await page
      .getByRole("button", {
        name: new RegExp(`Details for ${payeeToken}`, "i"),
      })
      .first()
      .click();
    await expect(
      captainMain(page).getByTestId("budget-rule-detail").first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      captainMain(page).getByText(/eref:ABC123XYZ999888777/i),
    ).toBeVisible();

    await clickReact(
      page
        .getByTestId("budget-rule-match-open")
        .filter({ visible: true })
        .first(),
    );
    const bookingSheet = captainSheet(page);
    await expect(
      bookingSheet.getByRole("heading", { name: /Edit booking|Edit actual/i }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(bookingSheet.getByTestId("budget-tx-payee")).toBeVisible();
  });
});
