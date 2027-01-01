import { expect, type Locator, type Page } from "@playwright/test";

import { clickReact } from "./clicks";
import { captainMain } from "./pages";
import { captainSheet } from "./sheets";

export async function mockSovereignRuntime(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("captain.budget.outbox.optin", "1");
  });
  await page.route("**/api/deployment/runtime", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        runtime: {
          mode: "sovereign",
          label: "Sovereign",
          registrationEnabled: false,
          googleLoginEnabled: false,
          appleLoginEnabled: false,
          passkeysEnabled: true,
          turnstileEnforced: false,
          donationsEnabled: false,
          subscriptionsEnabled: false,
          aiEnabledByDefault: true,
          showSovereignBanner: false,
          showUpgradePrompts: false,
          dataExportRestoreEnabled: false,
          saasPriceLabels: { pro: null, family: null },
        },
      }),
    });
  });
}

export async function waitForBudgetOutboxOptIn(page: Page) {
  await page.waitForFunction(
    () => localStorage.getItem("captain.budget.outbox.optin") === "1",
    { timeout: 15_000 },
  );
}

/** Drop Dexie DB + reload so schema stays compatible (native IDB breaks Dexie indexes). */
export async function resetBudgetOutboxDb(page: Page) {
  try {
    await page.evaluate(async () => {
      await new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase("captain-budget-outbox");
        request.onsuccess = () => resolve();
        request.onblocked = () => resolve();
        request.onerror = () => resolve();
      });
    });
  } catch (err: unknown) {
    // Tolerate navigation/context destroy during evaluate (can happen with concurrent reloads or route mocks)
    const message = err instanceof Error ? err.message : String(err);
    if (!message.includes("Execution context was destroyed")) {
      throw err;
    }
  }
  await page.reload({ waitUntil: "domcontentloaded" });
}

/** Mirrors browser offline state; dispatch the event when listeners should react (e.g. flush). */
export async function setNavigatorOnline(
  page: Page,
  online: boolean,
  options?: { dispatchEvent?: boolean },
) {
  const dispatchEvent = options?.dispatchEvent ?? true;
  await page.evaluate(
    ({ value, shouldDispatch }) => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        get: () => value,
      });
      if (shouldDispatch) {
        window.dispatchEvent(new Event(value ? "online" : "offline"));
      }
    },
    { value: online, shouldDispatch: dispatchEvent },
  );
}

/** Mini sheet mounts useBudgetOutboxEnabled on open — wait for sovereign runtime fetch. */
export async function waitForBudgetOutboxSheetReady(
  page: Page,
  options?: { awaitRuntimeResponse?: Promise<unknown> },
): Promise<void> {
  if (options?.awaitRuntimeResponse) {
    await options.awaitRuntimeResponse.catch(() => undefined);
  }
  await page.waitForFunction(
    () => localStorage.getItem("captain.budget.outbox.optin") === "1",
    { timeout: 15_000 },
  );
}

/** Opens the Actuals Plus → mini sheet (manual is no longer a FAB). */
export async function openQuickLogMiniSheet(page: Page): Promise<Locator> {
  const main = captainMain(page);
  const addBooking = main.getByTestId("budget-spend-add-booking").last();
  await expect(addBooking).toBeVisible({ timeout: 15_000 });

  await expect(async () => {
    const sheet = captainSheet(page);
    if (!(await sheet.isVisible())) {
      const runtimeReady = budgetOutboxRuntimeResponse(page);
      await clickReact(addBooking);
      await waitForBudgetOutboxSheetReady(page, {
        awaitRuntimeResponse: runtimeReady,
      });
    } else {
      await waitForBudgetOutboxSheetReady(page);
    }
    await expect(
      sheet.getByRole("heading", { name: /Log booking|Log actual|Quick log/i }),
    ).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  return captainSheet(page);
}

async function fillControlledField(locator: Locator, value: string) {
  await locator.click({ timeout: 5_000 });
  await locator.fill(value);
  await expect(locator).toHaveValue(value, { timeout: 5_000 });
}

export async function fillQuickLogMiniSheet(
  page: Page,
  data: { amount: string; payee: string; category: string },
): Promise<Locator> {
  await expect(async () => {
    const sheet = captainSheet(page);
    await expect(
      sheet.getByRole("heading", { name: /Log booking|Log actual|Quick log/i }),
    ).toBeVisible({ timeout: 3_000 });

    const amount = sheet.locator('[id$="-amount"]');
    await amount.click({ timeout: 5_000 });
    await amount.fill(data.amount);
    await expect(amount).toHaveValue(/41/, { timeout: 5_000 });
    await fillControlledField(sheet.locator('[id$="-payee"]'), data.payee);
    // BudgetCategorySelect is a popover listbox (button + role=option), not <select>.
    const catBtn = sheet.locator("button[id$='-category']").first();
    await expect(catBtn).toBeVisible({ timeout: 5_000 });
    await catBtn.click();
    const option = page
      .getByRole("option")
      .filter({ hasText: data.category })
      .first();
    await expect(option).toBeVisible({ timeout: 5_000 });
    await option.click();
    const moreInfo = sheet.getByText(/More information|Weitere Informationen/i);
    if (await moreInfo.isVisible().catch(() => false)) {
      await clickReact(moreInfo);
    }
    const account = sheet.getByTestId("budget-tx-account");
    await expect(account).toBeVisible({ timeout: 5_000 });
    const selected = (await account.getAttribute("data-value")) ?? "";
    if (!selected) {
      await clickReact(account);
      const firstOption = page
        .locator('[data-testid^="budget-tx-account-option-"]')
        .first();
      await expect(
        firstOption,
        "mini sheet has no cash account to link",
      ).toBeVisible({ timeout: 5_000 });
      await clickReact(firstOption);
    }
    await expect(account).toHaveAttribute("data-value", /\S+/, {
      timeout: 5_000,
    });
    await expect(
      sheet.getByRole("button", {
        name: /^Save$|^Save transaction$|^Speichern$/,
      }),
    ).toBeEnabled({ timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
  return captainSheet(page);
}

export function budgetOutboxRuntimeResponse(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.url().includes("/api/deployment/runtime") && response.ok(),
    { timeout: 15_000 },
  );
}

export function budgetOutboxSyncPost(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.url().includes("/api/budget/transactions") &&
      response.request().method() === "POST" &&
      response.ok(),
    { timeout: 40_000 },
  );
}

export async function expectConflictSheet(page: Page) {
  const sheet = page.locator('[data-slot="sheet-content"]');
  await expect(
    sheet.getByRole("heading", { name: "Sync needs your help" }),
  ).toBeVisible({ timeout: 20_000 });
  return sheet;
}

export function conflictFieldLocator(
  sheet: ReturnType<Page["locator"]>,
  side: "Your device" | "Server",
  label: string,
) {
  return sheet
    .locator("div")
    .filter({ hasText: `${side} · ${label}` })
    .first();
}
