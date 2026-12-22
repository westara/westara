import { beforeEach, describe, expect, it, vi } from "vitest";

import { DomainError } from "@/lib/api/domain-error-shared";

const getApiUserId = vi.hoisted(() => vi.fn());
const getBudgetTransactionsPage = vi.hoisted(() => vi.fn());
const getBudgetTransactions = vi.hoisted(() => vi.fn());
const resolveRequestLocale = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));
vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: () =>
    Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: () => resolveRequestLocale(),
}));
vi.mock("@/lib/captain/budget/budget-transactions", () => ({
  getBudgetTransactionsPage: (...args: unknown[]) =>
    getBudgetTransactionsPage(...args),
  getBudgetTransactions: (...args: unknown[]) => getBudgetTransactions(...args),
  getBudgetAccountCashFlow: vi.fn(async () => null),
  countBudgetAccountTransferBookings: vi.fn(async () => 0),
  createBudgetTransaction: vi.fn(),
  createBudgetTransactionsBulk: vi.fn(),
}));
vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: vi.fn(),
  mapHouseholdWriteError: () => null,
}));

import { GET } from "@/app/api/budget/transactions/route";

function getTransactions(query: string) {
  return GET(
    new Request(`https://westara.test/api/budget/transactions?${query}`),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getApiUserId.mockResolvedValue("user-1");
  resolveRequestLocale.mockResolvedValue("de");
  getBudgetTransactionsPage.mockResolvedValue({
    rows: [],
    hasMore: false,
    nextCursor: null,
  });
  getBudgetTransactions.mockResolvedValue([]);
});

describe("GET /api/budget/transactions search", () => {
  it("passes a normalized search and locale on Year-All", async () => {
    const res = await getTransactions("year=2026&search=%20%20Typora%20");
    expect(res.status).toBe(200);
    expect(resolveRequestLocale).toHaveBeenCalledOnce();
    expect(getBudgetTransactionsPage).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({
        year: 2026,
        search: "typora",
        locale: "de",
        limit: 500,
      }),
      { kind: "all" },
    );
  });

  it("caps search at 64 characters", async () => {
    const res = await getTransactions(`year=2026&search=${"a".repeat(100)}`);
    expect(res.status).toBe(200);
    const filters = getBudgetTransactionsPage.mock.calls[0]?.[1] as {
      search?: string;
    };
    expect(filters.search).toHaveLength(64);
    expect(filters.search).toBe("a".repeat(64));
  });

  it("omits search when the query param is absent", async () => {
    const res = await getTransactions("year=2026");
    expect(res.status).toBe(200);
    expect(resolveRequestLocale).not.toHaveBeenCalled();
    const filters = getBudgetTransactionsPage.mock.calls[0]?.[1] as {
      search?: string;
    };
    expect(filters.search).toBeUndefined();
  });

  it("maps a mismatched search cursor to 400", async () => {
    getBudgetTransactionsPage.mockRejectedValue(
      new DomainError("SEARCH_CURSOR_MISMATCH", {
        httpStatus: 400,
        message: "That search page is out of date. Search again.",
      }),
    );
    const res = await getTransactions("year=2026&search=typora&cursor=stale");
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("SEARCH_CURSOR_MISMATCH");
  });
});
