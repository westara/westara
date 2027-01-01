import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";

import { budgetSpendHref } from "@/lib/captain/budget/budget-period-shared";

import { createAccountViaApi } from "./accounts";
import { trackBudgetTransaction } from "./cleanup";
import { captainMain } from "./pages";

type SeedUnclearedImportOptions = {
  date?: string;
  payee?: string;
  amount?: number;
  category?: string;
};

export type CreateTrackedBudgetTransactionInput = {
  date: string;
  payee: string;
  amount: number;
  category?: string;
  flow?: "income" | "expense";
  cleared?: boolean;
  importHash?: string;
  notes?: string;
  accountId?: string;
};

type AccountsListResponse = {
  accounts?: Array<{ id?: string; accountType?: string; isActive?: boolean }>;
};

/** First active cash account, or create an ephemeral one for this tenant. */
export async function ensureE2eCashAccountId(
  request: APIRequestContext,
): Promise<string> {
  const response = await request.get("/api/settings/accounts");
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as AccountsListResponse;
  const cash = body.accounts?.find(
    (account) =>
      account.accountType === "bank_cash" &&
      account.isActive !== false &&
      Boolean(account.id),
  );
  if (cash?.id) return cash.id;
  return createAccountViaApi(request, {
    name: `E2E Cash ${Date.now()}`,
    accountType: "bank_cash",
  });
}

export type E2eBudgetSpendPeriod = {
  year: number;
  month: number;
  date: string;
};

function isoDateForPeriod(year: number, month: number, day = 15): string {
  const lastDay = new Date(year, month, 0).getDate();
  const safeDay = Math.min(Math.max(day, 1), lastDay);
  return `${year}-${String(month).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

/**
 * Create a budget transaction and register it for afterEach cleanup.
 * Prefer this over raw POSTs so the shared E2E tenant does not accumulate rows.
 */
export async function createTrackedBudgetTransaction(
  request: APIRequestContext,
  input: CreateTrackedBudgetTransactionInput,
): Promise<{ id: string; payee: string }> {
  const accountId = input.accountId ?? (await ensureE2eCashAccountId(request));
  const createRes = await request.post("/api/budget/transactions", {
    data: {
      date: input.date,
      payee: input.payee,
      amount: input.amount,
      category: input.category ?? "Groceries",
      flow: input.flow ?? "expense",
      accountId,
      ...(input.cleared != null ? { cleared: input.cleared } : {}),
      ...(input.importHash != null ? { importHash: input.importHash } : {}),
      ...(input.notes != null ? { notes: input.notes } : {}),
    },
  });
  const bodyText = await createRes.text();
  expect(
    createRes.ok(),
    `POST /api/budget/transactions failed (${createRes.status()}): ${bodyText}`,
  ).toBeTruthy();
  const body = JSON.parse(bodyText) as {
    row?: { id?: string; payee?: string };
  };
  const id = body.row?.id;
  expect(id, `create response missing row.id: ${bodyText}`).toBeTruthy();
  trackBudgetTransaction(id as string);
  return { id: id as string, payee: body.row?.payee ?? input.payee };
}

function budgetInboxRoot(page: Page): Locator {
  return captainMain(page).locator("#budget-transactions-inbox");
}

function budgetInboxSearch(inbox: Locator): Locator {
  return inbox.locator("#budget-inbox-search").or(
    inbox.getByRole("searchbox", {
      name: /Search bookings|Buchungen durchsuchen/i,
    }),
  );
}

/**
 * Actuals inbox is paginated (25/page). Search by unique payee so the row is
 * on the visible page even when the shared tenant has many leftover E2E rows.
 *
 * Retries fill + locate: soft navigations / remounts clear controlled search
 * state, and the table can re-render while locators are mid-click.
 */
export async function findBudgetInboxRow(
  page: Page,
  payeeToken: string,
  options?: { timeout?: number },
): Promise<Locator> {
  const timeout = options?.timeout ?? 20_000;
  const inbox = budgetInboxRoot(page);
  const search = budgetInboxSearch(inbox);
  const row = inbox.getByRole("row", { name: new RegExp(payeeToken, "i") });

  await expect(async () => {
    const cancelDelete = page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^(Cancel|Abbrechen)$/i });
    if (await cancelDelete.isVisible().catch(() => false)) {
      await cancelDelete.click();
    }
    await expect(search).toBeVisible({ timeout: 5_000 });
    await search.fill("");
    await search.fill(payeeToken);
    await expect(search).toHaveValue(payeeToken, { timeout: 3_000 });
    await expect(row).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout });

  return row;
}

/** Open the inbox edit sheet for a unique payee (search + resilient click). */
export async function openBudgetInboxRow(
  page: Page,
  payeeToken: string,
  options?: { timeout?: number },
): Promise<Locator> {
  const timeout = options?.timeout ?? 30_000;
  const inbox = budgetInboxRoot(page);
  const search = budgetInboxSearch(inbox);
  const row = inbox.getByRole("row", { name: new RegExp(payeeToken, "i") });
  const sheet = page.locator('[data-slot="sheet-content"]').last();

  await expect(async () => {
    await expect(search).toBeVisible({ timeout: 5_000 });
    await search.fill("");
    await search.fill(payeeToken);
    await expect(search).toHaveValue(payeeToken, { timeout: 3_000 });
    await expect(row).toBeVisible({ timeout: 5_000 });
    await row.scrollIntoViewIfNeeded();
    try {
      // The row's middle is its category, which opens its own list.
      await row.click({ timeout: 3_000, position: { x: 12, y: 12 } });
    } catch {
      await row.evaluate((el) => {
        if (el instanceof HTMLElement) el.click();
      });
    }
    await expect(
      sheet.getByRole("heading", {
        name: /Edit booking|Edit actual|Edit transaction/i,
      }),
    ).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout });

  return sheet;
}

/** Open the inbox edit sheet and delete the line (confirm dialog stays). */
export async function deleteBudgetInboxRow(
  page: Page,
  payeeToken: string,
  options?: { timeout?: number },
): Promise<void> {
  const timeout = options?.timeout ?? 30_000;
  const sheet = await openBudgetInboxRow(page, payeeToken, { timeout });
  const deleteBtn = sheet.getByTestId("budget-tx-delete");

  await expect(async () => {
    await expect(deleteBtn).toBeVisible({ timeout: 5_000 });
    await deleteBtn.click({ timeout: 3_000 });
    await expect(page.getByRole("button", { name: /^Delete$/i })).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout });
}

/** Delete year-scoped rows whose payee matches `payeePrefix` (pagination-safe). */
export async function purgeBudgetTransactionsByPayeePrefix(
  request: APIRequestContext,
  year: number,
  payeePrefix: string,
): Promise<number> {
  const ids: string[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 50; page++) {
    const params = new URLSearchParams({
      year: String(year),
      limit: "100",
    });
    if (cursor) params.set("cursor", cursor);
    const res = await request.get(
      `/api/budget/transactions?${params.toString()}`,
    );
    if (!res.ok()) break;
    const body = (await res.json()) as {
      rows?: Array<{ id: string; payee: string }>;
      hasMore?: boolean;
      nextCursor?: string | null;
    };
    for (const row of body.rows ?? []) {
      if (row.payee.startsWith(payeePrefix)) ids.push(row.id);
    }
    if (!body.hasMore || !body.nextCursor) break;
    cursor = body.nextCursor;
  }
  if (ids.length === 0) return 0;
  // bulk-delete accepts max 500
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    await request.post("/api/budget/transactions/bulk-delete", {
      data: { ids: chunk },
    });
  }
  return ids.length;
}

/** Matches the default year/month Actuals opens on (live calendar month). */
export async function resolveE2eBudgetSpendPeriod(
  _request: APIRequestContext,
): Promise<E2eBudgetSpendPeriod> {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return { year, month, date: isoDateForPeriod(year, month, now.getDate()) };
}

/** Creates an uncleared imported transaction.
 * Note: A lone import no longer triggers the reconcile badge (we only show it for detected duplicate pairs).
 * For tests that need the badge, also create a matching manual entry.
 */
export async function seedUnclearedBudgetImport(
  request: APIRequestContext,
  options: SeedUnclearedImportOptions = {},
): Promise<string> {
  const importHash = `e2e-uncleared-${Date.now()}`;
  const accountId = await ensureE2eCashAccountId(request);
  const createRes = await request.post("/api/budget/transactions", {
    data: {
      date:
        options.date ??
        isoDateForPeriod(new Date().getFullYear(), new Date().getMonth() + 1),
      payee: options.payee ?? "E2E Uncleared Import",
      amount: options.amount ?? 12.34,
      category: options.category ?? "Groceries",
      flow: "expense",
      accountId,
      importHash,
      cleared: false,
    },
  });
  expect(createRes.ok()).toBeTruthy();
  const body = (await createRes.json()) as { row?: { id?: string } };
  const id = body.row?.id;
  expect(id).toBeTruthy();
  trackBudgetTransaction(id as string);
  return id as string;
}

/** Seeds an uncleared import in the month Actuals opens by default. */
export async function seedUnclearedBudgetImportForSpendView(
  request: APIRequestContext,
): Promise<E2eBudgetSpendPeriod & { id: string; spendPath: string }> {
  const period = await resolveE2eBudgetSpendPeriod(request);
  const id = await seedUnclearedBudgetImport(request, { date: period.date });
  return {
    ...period,
    id,
    spendPath: budgetSpendHref(period.year, period.month),
  };
}
