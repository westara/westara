import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBudgetRefreshSequencer,
  fetchBudgetRefreshPayload,
} from "@/lib/captain/budget/budget-refresh-client-shared";

const {
  fetchBudgetEntriesClient,
  fetchBudgetTransactions,
  fetchBudgetTransactionsPage,
} = vi.hoisted(() => ({
  fetchBudgetEntriesClient: vi.fn(),
  fetchBudgetTransactions: vi.fn(),
  fetchBudgetTransactionsPage: vi.fn(),
}));

vi.mock("@/lib/captain/budget/budget-entries-client-shared", () => ({
  fetchBudgetEntriesClient,
}));

vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  fetchBudgetTransactions,
  fetchBudgetTransactionsPage,
}));

const entry = {
  id: "e1",
  year: 2026,
  month: 1,
  category: "Rent",
  flow: "expense" as const,
  entryKind: "fixed" as const,
  recurrence: "monthly" as const,
  planned: 900,
  actual: 0,
  variance: -900,
  notes: null,
};

describe("fetchBudgetRefreshPayload", () => {
  beforeEach(() => {
    fetchBudgetEntriesClient.mockReset();
    fetchBudgetTransactions.mockReset();
    fetchBudgetTransactionsPage.mockReset();
  });

  it("loads entries only for forecast scope", async () => {
    fetchBudgetEntriesClient.mockResolvedValueOnce([entry]);
    const payload = await fetchBudgetRefreshPayload("forecast");
    expect(payload).toEqual({ entries: [entry] });
    expect(fetchBudgetTransactions).not.toHaveBeenCalled();
  });

  it("loads entries and transactions for spend scope", async () => {
    fetchBudgetEntriesClient.mockResolvedValueOnce([entry]);
    fetchBudgetTransactionsPage.mockResolvedValueOnce({
      rows: [],
      hasMore: false,
      nextCursor: null,
      cashFlow: null,
    });
    const payload = await fetchBudgetRefreshPayload("spend", {
      year: 2026,
      month: 7,
    });
    expect(payload.entries).toEqual([entry]);
    expect(payload.transactions).toEqual([]);
    expect(payload.accountCashFlow).toBeNull();
    expect(fetchBudgetTransactionsPage).toHaveBeenCalledWith({
      year: 2026,
      month: 7,
      accountId: undefined,
    });
    expect(fetchBudgetTransactions).not.toHaveBeenCalled();
  });

  it("loads year-All spend first page via page fetch", async () => {
    const sql = {
      incomeActual: 1200,
      expenseActual: 80,
      netActual: 1120,
    };
    fetchBudgetEntriesClient.mockResolvedValueOnce([entry]);
    fetchBudgetTransactionsPage.mockResolvedValueOnce({
      rows: [],
      hasMore: true,
      nextCursor: "cursor-1",
      cashFlow: sql,
    });
    const payload = await fetchBudgetRefreshPayload("spend", {
      year: 2026,
      accountId: "550e8400-e29b-41d4-a716-446655440000",
    });
    expect(payload.entries).toEqual([entry]);
    expect(payload.transactions).toEqual([]);
    expect(payload.transactionsHasMore).toBe(true);
    expect(payload.transactionsCursor).toBe("cursor-1");
    expect(payload.accountCashFlow).toEqual(sql);
    expect(fetchBudgetTransactionsPage).toHaveBeenCalledWith({
      year: 2026,
      accountId: "550e8400-e29b-41d4-a716-446655440000",
    });
    expect(fetchBudgetTransactions).not.toHaveBeenCalled();
  });
});

describe("createBudgetRefreshSequencer", () => {
  it("skips stale task results when a newer refresh was requested", async () => {
    const sequencer = createBudgetRefreshSequencer();
    let firstFinished = false;
    let secondApplied = false;

    const first = sequencer.run(async (requestId) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (sequencer.isLatest(requestId)) {
        firstFinished = true;
      }
    });

    const second = sequencer.run(async (requestId) => {
      await Promise.resolve();
      if (sequencer.isLatest(requestId)) {
        secondApplied = true;
      }
    });

    await Promise.all([first, second]);
    expect(firstFinished).toBe(false);
    expect(secondApplied).toBe(true);
  });
});
