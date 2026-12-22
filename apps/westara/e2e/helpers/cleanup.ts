import type { APIRequestContext } from "@playwright/test";

const trackedTransactionIds = new Set<string>();
const trackedBudgetTransactionIds = new Set<string>();
const trackedSymbols = new Set<string>();
const trackedYearEndYears = new Set<number>();

/** Prefix for ephemeral E2E trade symbols — safe to bulk-delete from logbook. */
export const E2E_EPHEMERAL_SYMBOL_PREFIX = "E2E";

export function isEphemeralE2eSymbol(symbol: string): boolean {
  return symbol.toUpperCase().startsWith(E2E_EPHEMERAL_SYMBOL_PREFIX);
}

export function trackE2eTransaction(
  transactionId: string,
  symbol?: string,
): void {
  trackedTransactionIds.add(transactionId);
  if (symbol) {
    trackedSymbols.add(symbol.toUpperCase());
  }
}

export function trackBudgetTransaction(transactionId: string): void {
  trackedBudgetTransactionIds.add(transactionId);
}

export function trackE2eSymbol(symbol: string): void {
  trackedSymbols.add(symbol.toUpperCase());
}

export function trackYearEndAumYear(year: number): void {
  trackedYearEndYears.add(year);
}

export function resetE2eTracker(): void {
  trackedTransactionIds.clear();
  trackedBudgetTransactionIds.clear();
  trackedSymbols.clear();
  trackedYearEndYears.clear();
}

async function deleteLogbookTransaction(
  request: APIRequestContext,
  transactionId: string,
): Promise<void> {
  const response = await request.delete(
    `/api/logbook/transactions/${transactionId}`,
  );
  if (![200, 404].includes(response.status())) {
    const body = await response.text().catch(() => "");
    console.warn(
      `E2E cleanup: could not delete transaction ${transactionId} (${response.status()}): ${body}`,
    );
  }
}

async function deleteTransactionsForSymbol(
  request: APIRequestContext,
  symbol: string,
): Promise<void> {
  const listResponse = await request.get(
    `/api/logbook/transactions?query=${encodeURIComponent(symbol)}&pageSize=100`,
  );
  if (!listResponse.ok()) return;

  const body = (await listResponse.json()) as {
    rows?: Array<{ id: string; symbol: string }>;
  };
  const normalized = symbol.toUpperCase();

  for (const row of body.rows ?? []) {
    if (row.symbol.toUpperCase() === normalized) {
      await deleteLogbookTransaction(request, row.id);
    }
  }
}

async function deleteBudgetTransaction(
  request: APIRequestContext,
  transactionId: string,
): Promise<void> {
  const response = await request.delete(
    `/api/budget/transactions/${transactionId}`,
  );
  if (![200, 404].includes(response.status())) {
    const body = await response.text().catch(() => "");
    console.warn(
      `E2E cleanup: could not delete budget transaction ${transactionId} (${response.status()}): ${body}`,
    );
  }
}

/** Removes per-test ephemeral rows from the shared E2E captain tenant. */
export async function cleanupE2eTestData(
  request: APIRequestContext,
): Promise<void> {
  const transactionIds = [...trackedTransactionIds];
  const budgetTransactionIds = [...trackedBudgetTransactionIds];
  const symbols = [...trackedSymbols];
  const yearEndYears = [...trackedYearEndYears];
  resetE2eTracker();

  for (const transactionId of budgetTransactionIds) {
    await deleteBudgetTransaction(request, transactionId);
  }

  for (const transactionId of transactionIds) {
    await deleteLogbookTransaction(request, transactionId);
  }

  for (const symbol of symbols) {
    if (!isEphemeralE2eSymbol(symbol)) continue;
    await deleteTransactionsForSymbol(request, symbol);
  }

  for (const year of yearEndYears) {
    const response = await request.delete(
      `/api/reports/year-end-aum?year=${year}`,
    );
    if (![200, 404].includes(response.status())) {
      const body = await response.text().catch(() => "");
      console.warn(
        `E2E cleanup: could not delete year-end AUM ${year} (${response.status()}): ${body}`,
      );
    }
  }
}
