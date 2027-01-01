import {
  FAMILY_WEALTH_BRIDGE_EMPTY_TITLE,
  FAMILY_WEALTH_EXPLAIN_MY_NUMBERS_LABEL,
  FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_TITLE,
  FAMILY_WEALTH_LIVE_MOMENT_TITLE,
} from "@/lib/captain/core/family-wealth-copy-shared";
import { loginAsCaptain } from "./helpers/auth";
import {
  createTrackedBudgetTransaction,
  purgeBudgetTransactionsByPayeePrefix,
  seedUnclearedBudgetImport,
  seedUnclearedBudgetImportForSpendView,
} from "./helpers/budget-fixtures";
import { gotoCaptain } from "./helpers/navigation";
import {
  budgetDuplicatesWhisper,
  captainMain,
  openBudgetDuplicateReviewSheet,
  waitForBridgeShell,
  waitForSpendReady,
} from "./helpers/pages";
import { expect, test } from "./test";

test.describe("bridge signals smoke", () => {
  test("seeded captain is not day-0 empty theater on bridge", async ({
    page,
  }) => {
    await loginAsCaptain(page);
    await gotoCaptain(page, "/bridge");
    await waitForBridgeShell(page);
    // Progressive empty onboarding title stays off once fleet/budget seed ran.
    // Einrichten may still be visible when bank, cash, or BTC is open.
    // A plan-locked invite does not keep the card up. That is not the empty dead zone.
    await expect(
      page.getByRole("heading", {
        name: FAMILY_WEALTH_BRIDGE_EMPTY_TITLE,
        exact: true,
      }),
    ).toHaveCount(0);
    // Progressive onboarding title only — not the live-moment heading (substring).
    await expect(
      page.getByRole("heading", {
        name: "Your family's total wealth",
        exact: true,
      }),
    ).toHaveCount(0);

    const commandCenter = page
      .getByRole("heading", {
        name: FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_TITLE,
      })
      .or(
        page.getByRole("heading", {
          name: FAMILY_WEALTH_LIVE_MOMENT_TITLE,
        }),
      )
      .or(page.getByTestId("bridge-activation-checklist"))
      .or(captainMain(page).getByText(/^(Wealth|Vermögen|Total|Gesamt)$/));

    await expect(commandCenter.first()).toBeVisible({ timeout: 15_000 });
  });

  test("recap investment report never points at dead /reports/dashboard", async ({
    page,
  }) => {
    await loginAsCaptain(page);
    await gotoCaptain(page, "/bridge");
    await waitForBridgeShell(page);

    const dead = page.locator('a[href*="/reports/dashboard"]');
    await expect(dead).toHaveCount(0);

    const investmentReport = page.getByRole("link", {
      name: /Investment report/i,
    });
    const hasReportCta = (await investmentReport.count()) > 0;
    test.skip(
      !hasReportCta,
      "No investment-report CTA on this captain's recap",
    );
    await expect(investmentReport.first()).toHaveAttribute(
      "href",
      "/reports/realized",
    );
  });

  test("actuals duplicate review sheet includes explain link", async ({
    page,
    request,
  }) => {
    const year = 2098;
    const month = 4;
    const date = "2098-04-15";
    const payeePrefix = "E2E Dup Review ";
    await purgeBudgetTransactionsByPayeePrefix(request, year, payeePrefix);
    const payee = `${payeePrefix}${Date.now()}`;
    await seedUnclearedBudgetImport(request, { date, payee, amount: 12.34 });
    await createTrackedBudgetTransaction(request, {
      date,
      payee,
      amount: 12.34,
      category: "Groceries",
      flow: "expense",
    });

    await gotoCaptain(page, `/budget/spend?year=${year}&month=${month}`);
    await waitForSpendReady(page);

    const reviewSheet = await openBudgetDuplicateReviewSheet(page);
    await expect(
      reviewSheet.getByRole("button", {
        name: new RegExp(
          `${FAMILY_WEALTH_EXPLAIN_MY_NUMBERS_LABEL} reconcile status`,
          "i",
        ),
      }),
    ).toBeVisible();
  });

  test("keep both drops the actuals duplicate whisper after leaving the panel", async ({
    page,
    request,
  }) => {
    const year = 2097;
    const month = 4;
    const date = "2097-04-15";
    const payeePrefix = "E2E Keep Both ";
    await purgeBudgetTransactionsByPayeePrefix(request, year, payeePrefix);
    const payee = `${payeePrefix}${Date.now()}`;
    await seedUnclearedBudgetImport(request, { date, payee, amount: 12.34 });
    await createTrackedBudgetTransaction(request, {
      date,
      payee,
      amount: 12.34,
      category: "Groceries",
      flow: "expense",
    });

    await gotoCaptain(page, `/budget/spend?year=${year}&month=${month}`);
    await waitForSpendReady(page);

    const reviewSheet = await openBudgetDuplicateReviewSheet(page);

    await expect(
      reviewSheet.getByRole("button", { name: payeePrefix.trim() }).first(),
    ).toBeVisible();
    await reviewSheet.getByTestId("budget-reconcile-keep-both").click();

    await expect(reviewSheet).toBeHidden({ timeout: 15_000 });
    await expect(budgetDuplicatesWhisper(page)).toHaveCount(0);
  });

  test("bridge shows explain links on fleet KPIs when data exists", async ({
    page,
  }) => {
    await gotoCaptain(page, "/bridge");
    await waitForBridgeShell(page);

    const explainLinks = page.getByRole("button", {
      name: new RegExp(FAMILY_WEALTH_EXPLAIN_MY_NUMBERS_LABEL, "i"),
    });
    const wealthExplain = page.locator(".bridge-net-worth-trend").filter({
      has: explainLinks,
    });
    const hasTarget = (await wealthExplain.count()) > 0;
    test.skip(!hasTarget, "Seeded captain has no bridge wealth explain target");

    await wealthExplain.first().hover();
    await expect(
      wealthExplain.first().getByRole("button", {
        name: new RegExp(FAMILY_WEALTH_EXPLAIN_MY_NUMBERS_LABEL, "i"),
      }),
    ).toBeVisible();
  });

  test("passive tip cards are not shown on Overview", async ({ page }) => {
    await loginAsCaptain(page);
    await gotoCaptain(page, "/bridge");
    await waitForBridgeShell(page);

    await expect(
      page.getByRole("heading", {
        name: /Money free to decide|Bargeld noch frei/,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /at a glance$/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Share with your partner" }),
    ).toHaveCount(0);
  });
});

/**
 * Post-deploy smoke — run via `pnpm smoke:deploy` against PLAYWRIGHT_BASE_URL.
 * Tag: @deploy (excluded from `pnpm test:e2e:fast`).
 */
test.describe("@deploy post-deploy smoke", () => {
  test("bridge shows a command center, not a fleet-only dead zone", {
    tag: "@deploy",
  }, async ({ page }) => {
    await gotoCaptain(page, "/bridge");
    await waitForBridgeShell(page);

    const commandCenter = page
      .getByRole("heading", {
        name: FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_TITLE,
      })
      .or(
        page.getByRole("heading", {
          name: FAMILY_WEALTH_LIVE_MOMENT_TITLE,
        }),
      )
      .or(
        page.getByRole("heading", {
          name: FAMILY_WEALTH_BRIDGE_EMPTY_TITLE,
        }),
      )
      .or(page.getByTestId("bridge-activation-checklist"))
      .or(captainMain(page).getByText(/^(Wealth|Vermögen|Total|Gesamt)$/));

    await expect(commandCenter.first()).toBeVisible({ timeout: 15_000 });
  });

  test("actuals shows reconcile status badge", { tag: "@deploy" }, async ({
    page,
    request,
  }) => {
    const { spendPath, date } =
      await seedUnclearedBudgetImportForSpendView(request);

    // Create a matching manual row so a duplicate pair is detected
    await createTrackedBudgetTransaction(request, {
      date,
      payee: "E2E Uncleared Import",
      amount: 12.34,
      category: "Groceries",
      flow: "expense",
    });

    await gotoCaptain(page, spendPath);
    await waitForSpendReady(page);

    const status = budgetDuplicatesWhisper(page);
    await expect(status).toHaveCount(1);
    await expect(status).toBeVisible({ timeout: 15_000 });
    await expect(status).toHaveText(/\d+\s+duplicates?/i);
  });

  test("bridge snapshot export is reachable in the header menu when signal present", {
    tag: "@deploy",
  }, async ({ page }) => {
    await gotoCaptain(page, "/bridge");
    await waitForBridgeShell(page);

    const menuBtn = page.getByTestId("bridge-household-snapshot-header");
    const visible = await menuBtn.isVisible().catch(() => false);
    test.skip(
      !visible,
      "Captain has no household snapshot signal on this environment",
    );

    await menuBtn.click();
    const exportRow = page.getByTestId("bridge-household-snapshot-export-row");
    test.skip(
      !(await exportRow.isVisible().catch(() => false)),
      "Captain has no household snapshot signal on this environment",
    );
    await expect(exportRow).not.toHaveAttribute("aria-disabled", "true");
  });
});
