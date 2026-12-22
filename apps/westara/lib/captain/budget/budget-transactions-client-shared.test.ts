import { describe, expect, it } from "vitest";
import {
  BudgetTransactionApiError,
  buildBudgetTransactionsQuery,
  isBudgetOutboxConflictError,
  isRetriableBudgetTransactionError,
} from "@/lib/captain/budget/budget-transactions-client-shared";
import { budgetTransactionBulkAssignSchema } from "@/lib/validations";

describe("buildBudgetTransactionsQuery", () => {
  it("includes category for Year-All category-scoped fetches", () => {
    const qs = buildBudgetTransactionsQuery({
      year: 2026,
      category: "Asset Sale Proceeds",
      limit: 50,
    });
    const params = new URLSearchParams(qs);
    expect(params.get("year")).toBe("2026");
    expect(params.get("category")).toBe("Asset Sale Proceeds");
    expect(params.get("limit")).toBe("50");
    expect(params.get("month")).toBeNull();
  });

  it("includes accountId when set", () => {
    const qs = buildBudgetTransactionsQuery({
      year: 2026,
      accountId: "550e8400-e29b-41d4-a716-446655440000",
    });
    const params = new URLSearchParams(qs);
    expect(params.get("accountId")).toBe(
      "550e8400-e29b-41d4-a716-446655440000",
    );
  });

  it("marks one-account wallet history as unbounded", () => {
    const qs = buildBudgetTransactionsQuery({
      accountId: "550e8400-e29b-41d4-a716-446655440000",
      unbounded: true,
    });
    const params = new URLSearchParams(qs);
    expect(params.get("accountId")).toBe(
      "550e8400-e29b-41d4-a716-446655440000",
    );
    expect(params.get("unbounded")).toBe("1");
    expect(params.get("year")).toBeNull();
  });

  it("does not mark a year-scoped Actuals fetch as unbounded", () => {
    const qs = buildBudgetTransactionsQuery({
      year: 2026,
      accountId: "550e8400-e29b-41d4-a716-446655440000",
      unbounded: true,
    });
    const params = new URLSearchParams(qs);
    expect(params.get("unbounded")).toBeNull();
    expect(params.get("year")).toBe("2026");
  });

  it("omits blank category", () => {
    const qs = buildBudgetTransactionsQuery({
      year: 2026,
      month: 1,
      category: "  ",
    });
    const params = new URLSearchParams(qs);
    expect(params.get("category")).toBeNull();
    expect(params.get("month")).toBe("1");
  });

  it("sends a capped Year-All search and drops a blank one", () => {
    const qs = buildBudgetTransactionsQuery({
      year: 2026,
      search: "  Typora  ",
    });
    expect(new URLSearchParams(qs).get("search")).toBe("typora");
    const blank = buildBudgetTransactionsQuery({
      year: 2026,
      search: "   ",
    });
    expect(new URLSearchParams(blank).get("search")).toBeNull();
    const long = buildBudgetTransactionsQuery({
      year: 2026,
      search: "a".repeat(100),
    });
    expect(new URLSearchParams(long).get("search")).toHaveLength(64);
  });

  it("asks for the import-impact month ledger only when requested", () => {
    const impact = buildBudgetTransactionsQuery({
      year: 2026,
      month: 11,
      importImpact: true,
    });
    const params = new URLSearchParams(impact);
    expect(params.get("importImpact")).toBe("1");
    expect(params.get("year")).toBe("2026");
    expect(params.get("month")).toBe("11");
    const plain = buildBudgetTransactionsQuery({
      year: 2026,
      month: 11,
    });
    expect(new URLSearchParams(plain).get("importImpact")).toBeNull();
  });
});

describe("budgetTransactionBulkAssignSchema", () => {
  it("requires ids and a target account", () => {
    expect(() =>
      budgetTransactionBulkAssignSchema.parse({
        ids: ["550e8400-e29b-41d4-a716-446655440000"],
      }),
    ).toThrow();
    expect(
      budgetTransactionBulkAssignSchema.parse({
        ids: ["550e8400-e29b-41d4-a716-446655440000"],
        accountId: "550e8400-e29b-41d4-a716-446655440001",
      }),
    ).toEqual({
      ids: ["550e8400-e29b-41d4-a716-446655440000"],
      accountId: "550e8400-e29b-41d4-a716-446655440001",
    });
  });
});

describe("budget transaction API errors", () => {
  it("treats validation and not-found as outbox conflicts (not silent retry)", () => {
    expect(
      isBudgetOutboxConflictError(new BudgetTransactionApiError("gone", 404)),
    ).toBe(true);
    expect(
      isBudgetOutboxConflictError(new BudgetTransactionApiError("stale", 409)),
    ).toBe(true);
    expect(
      isBudgetOutboxConflictError(new BudgetTransactionApiError("bad", 400)),
    ).toBe(true);
    expect(
      isBudgetOutboxConflictError(new BudgetTransactionApiError("auth", 401)),
    ).toBe(true);
    expect(
      isBudgetOutboxConflictError(new BudgetTransactionApiError("server", 503)),
    ).toBe(false);
  });

  it("treats 5xx and network failures as retriable", () => {
    expect(
      isRetriableBudgetTransactionError(
        new BudgetTransactionApiError("server", 503),
      ),
    ).toBe(true);
    expect(
      isRetriableBudgetTransactionError(
        new BudgetTransactionApiError("validation", 400),
      ),
    ).toBe(false);
    expect(
      isRetriableBudgetTransactionError(new TypeError("fetch failed")),
    ).toBe(true);
  });
});
