import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";

import { clickReact } from "./clicks";
import { waitForAccountsReady } from "./pages";

/** Portfolio account created by ensureFleetAccount for logbook buy/sell flows. */
export const E2E_TRADE_ACCOUNT_NAME = "Brokerage";

type AccountListItem = { id: string; name: string };

export type E2eAccountType =
  | "bank_cash"
  | "bank_portfolio"
  | "btc_wallet"
  | "btc_exchange";

function accountHubSheet(page: Page) {
  return page.locator(".accounts-hub-sheet");
}

/** Creates an ephemeral account via API. Caller must delete in finally. */
export async function createAccountViaApi(
  request: APIRequestContext,
  options: {
    name: string;
    accountType: E2eAccountType;
    network?: string;
  },
): Promise<string> {
  const response = await request.post("/api/settings/accounts", {
    data: {
      name: options.name,
      accountType: options.accountType,
      ...(options.network ? { network: options.network } : {}),
    },
  });
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as { account?: { id?: string } };
  const accountId = body.account?.id;
  expect(accountId).toBeTruthy();
  if (!accountId) throw new Error("Account create response missing id");
  return accountId;
}

export async function deleteAccountViaApi(
  request: APIRequestContext,
  accountId: string,
): Promise<void> {
  await request
    .delete(`/api/settings/accounts/${accountId}`)
    .catch(() => undefined);
}

/** Data rows only — owner group headers and spacer `tr`s are skipped. */
export function accountsTableRow(page: Page, index = 0): Locator {
  return page.locator(".fleet-table-shell table tbody tr.fleet-row").nth(index);
}

/** Resolves an account id via API (avoids hub navigation in setup helpers). */
export async function getAccountIdByName(
  page: Page,
  name: string = E2E_TRADE_ACCOUNT_NAME,
): Promise<string> {
  const response = await page.request.get("/api/settings/accounts");
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { accounts?: AccountListItem[] };
  const account = body.accounts?.find((row) => row.name === name);
  expect(account?.id).toBeTruthy();
  if (!account?.id) {
    throw new Error(`Account "${name}" not found`);
  }
  return account.id;
}

/** Opens the account hub sheet for a named account (desktop table or mobile card). */
export async function openAccountHubByName(
  page: Page,
  name: string = E2E_TRADE_ACCOUNT_NAME,
) {
  await waitForAccountsReady(page);
  const hubName = new RegExp(
    `View overview for ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
    "i",
  );

  // Desktop: clickable <tr> (role=button). Owner-grouped rows also spread
  // dnd-kit `role="button"`. Ungrouped rows used to be implicit `row` only —
  // match both. Mobile cards are real buttons (`md:hidden` on desktop).
  const tableShell = page.locator(".fleet-table-shell");
  const desktopHub = tableShell
    .getByRole("button", { name: hubName })
    .or(tableShell.getByRole("row", { name: hubName }));
  const mobileHub = page
    .locator("ul.fleet-stagger, section.fleet-stagger")
    .getByRole("button", { name: hubName });
  const visibleHub = desktopHub.or(mobileHub).filter({ visible: true }).first();
  await expect(visibleHub).toBeVisible({
    timeout: 15_000,
  });

  // Re-query inside toPass: table re-renders detach locators mid-scroll/click.
  await expect(async () => {
    const desktopVisible = desktopHub.filter({ visible: true }).first();
    if (await desktopVisible.isVisible().catch(() => false)) {
      await desktopVisible.click();
    } else {
      await mobileHub.filter({ visible: true }).first().click();
    }
    await expect(accountHubSheet(page)).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });

  await expect(
    accountHubSheet(page).getByText("Account overview", { exact: true }),
  ).toBeVisible();
}

/** Hub footer Edit account → form sheet (rows no longer have an inline Edit control). */
export async function openAccountEditFromHub(page: Page) {
  const hub = accountHubSheet(page);
  await expect(
    hub.getByText("Account overview", { exact: true }),
  ).toBeVisible();
  await clickReact(
    hub.getByRole("button", { name: /Edit account|Konto bearbeiten/i }),
  );
  const form = page.getByTestId("account-form-sheet");
  await expect(form).toBeVisible({ timeout: 10_000 });
  return form;
}

export async function openAccountEditByName(page: Page, name: string) {
  await openAccountHubByName(page, name);
  return openAccountEditFromHub(page);
}

/** Opens the account hub sheet via the account name (avoids events/color/edit controls). */
export async function openAccountHub(page: Page, rowIndex = 0) {
  await waitForAccountsReady(page);
  const desktopRow = accountsTableRow(page, rowIndex);
  const mobileHub = page.getByRole("button", {
    name: /View overview for .+/i,
  });
  if (await desktopRow.isVisible()) {
    await desktopRow.locator("td").first().click();
  } else {
    await mobileHub.nth(rowIndex).click();
  }
  const sheet = accountHubSheet(page);
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  await expect(
    sheet.getByText("Account overview", { exact: true }),
  ).toBeVisible();
}

export function accountHubLogbookLink(page: Page) {
  return accountHubAction(page, /View Activity/i);
}

export function accountHubAction(page: Page, name: string | RegExp): Locator {
  return accountHubSheet(page)
    .locator(".accounts-hub-action")
    .filter({ hasText: name });
}

export async function openAccountLogbookFromHub(page: Page) {
  const logbookLink = accountHubLogbookLink(page);
  await expect(logbookLink).toBeVisible();
  await Promise.all([
    page.waitForURL("**/log?accountId=*", { waitUntil: "domcontentloaded" }),
    logbookLink.click(),
  ]);
}
