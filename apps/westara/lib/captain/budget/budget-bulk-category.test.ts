import { beforeEach, describe, expect, it, vi } from "vitest";

const ACTOR = "user-1";
const OTHER = "user-2";
const ACCOUNT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const mocks = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  updates: [] as { category: string }[],
  role: "owner",
  rollup: vi.fn(async (..._args: unknown[]) => {}),
  floor: vi.fn(async (..._args: unknown[]) => {}),
  wallet: vi.fn(async (..._args: unknown[]) => {}),
  audit: vi.fn(async (..._args: unknown[]) => {}),
}));

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => ({
    actorUserId: ACTOR,
    writeUserId: ACTOR,
    filterUserIds: [ACTOR, OTHER],
    memberUserIds: [ACTOR, OTHER],
    role: mocks.role,
    filter: { kind: "all" },
    householdId: "hh-1",
  })),
  ledgerUserIdPredicate: () => ({ kind: "eq" }),
  withHouseholdLedgerWrite: async (
    _scope: unknown,
    fn: (db: unknown) => Promise<unknown>,
  ) =>
    fn({
      select: () => ({
        from: () => ({ where: async () => mocks.rows }),
      }),
      update: () => ({
        set: (patch: { category: string }) => {
          mocks.updates.push(patch);
          return { where: async () => [] };
        },
      }),
    }),
}));
vi.mock("@/lib/captain/audit/domain-mutation-audit", () => ({
  recordStaffDomainMutation: mocks.audit,
}));
vi.mock("@/lib/captain/budget/budget-cash-floor", () => ({
  assertDesignatedPortemonnaieNonNegative: mocks.floor,
}));
vi.mock("@/lib/captain/budget/budget-cash-wallet", () => ({
  assertCashWalletWriteAllowed: mocks.wallet,
}));
vi.mock("@/lib/captain/budget/budget-custom-categories", () => ({
  getBudgetCustomCategories: async () => [],
}));
vi.mock("@/lib/captain/budget/budget-transactions-rollup", () => ({
  rollupForTransaction: mocks.rollup,
}));

import { categorizeBudgetTransactions } from "@/lib/captain/budget/budget-bulk-category";
import {
  BUDGET_BULK_CATEGORY_MAX,
  budgetBulkCategoryFlow,
} from "@/lib/captain/budget/budget-bulk-category-shared";

function row(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    userId: ACTOR,
    accountId: ACCOUNT,
    date: "2026-12-03",
    category: "Other",
    flow: "expense",
    splitRole: null,
    ...over,
  };
}

const groceries = (...ids: string[]) =>
  ids.map((id) => ({ id, category: "Groceries" }));

describe("categorizeBudgetTransactions", () => {
  beforeEach(() => {
    mocks.rows = [];
    mocks.updates = [];
    for (const fn of [mocks.rollup, mocks.floor, mocks.wallet, mocks.audit]) {
      fn.mockReset();
      fn.mockResolvedValue(undefined);
    }
  });

  it("sets one category and refreshes each month's totals once", async () => {
    mocks.rows = [
      row("a"),
      row("b", { date: "2026-12-20" }),
      row("c", { date: "2026-11-02" }),
    ];
    const result = await categorizeBudgetTransactions(
      ACTOR,
      groceries("a", "b", "c"),
    );
    expect(result).toEqual({ updated: 3 });
    expect(mocks.updates.map((patch) => patch.category)).toEqual(["Groceries"]);
    const totals = mocks.rollup.mock.calls.map(
      ([, user, date, category, flow]) =>
        [user, String(date).slice(0, 7), category, flow].join("|"),
    );
    expect(totals.sort()).toEqual([
      "user-1|2026-11|Groceries|expense",
      "user-1|2026-11|Other|expense",
      "user-1|2026-12|Groceries|expense",
      "user-1|2026-12|Other|expense",
    ]);
    expect(mocks.floor).toHaveBeenCalledOnce();
  });

  it("gives every booking its own category back on undo", async () => {
    mocks.rows = [
      row("a", { category: "Groceries" }),
      row("b", { category: "Groceries" }),
    ];
    await categorizeBudgetTransactions(ACTOR, [
      { id: "a", category: "Other" },
      { id: "b", category: "Restaurants" },
    ]);
    expect(mocks.updates.map((patch) => patch.category).sort()).toEqual([
      "Other",
      "Restaurants",
    ]);
  });

  it("writes nothing for bookings that already have the category", async () => {
    mocks.rows = [row("a", { category: "Groceries" })];
    const result = await categorizeBudgetTransactions(ACTOR, groceries("a"));
    expect(result).toEqual({ updated: 0 });
    expect(mocks.updates).toEqual([]);
    expect(mocks.rollup).not.toHaveBeenCalled();
  });

  it("refuses the whole request when one booking is gone", async () => {
    mocks.rows = [row("a")];
    await expect(
      categorizeBudgetTransactions(ACTOR, groceries("a", "gone")),
    ).rejects.toMatchObject({ code: "CATEGORIZE_ROWS_NOT_WRITABLE" });
    expect(mocks.updates).toEqual([]);
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("refuses the whole request for a split booking", async () => {
    mocks.rows = [row("a"), row("b", { splitRole: "identity" })];
    await expect(
      categorizeBudgetTransactions(ACTOR, groceries("a", "b")),
    ).rejects.toMatchObject({ code: "SPLIT_FROZEN" });
    expect(mocks.updates).toEqual([]);
  });

  it("refuses a spending category on income, with nothing written", async () => {
    mocks.rows = [row("a"), row("b", { flow: "income" })];
    await expect(
      categorizeBudgetTransactions(ACTOR, groceries("a", "b")),
    ).rejects.toMatchObject({ code: "INVALID_CATEGORY" });
    expect(mocks.updates).toEqual([]);
  });

  it("stops at a wallet the actor may not write", async () => {
    mocks.rows = [row("a")];
    mocks.wallet.mockRejectedValue(new Error("wallet"));
    await expect(
      categorizeBudgetTransactions(ACTOR, groceries("a")),
    ).rejects.toThrow("wallet");
    expect(mocks.updates).toEqual([]);
  });

  it("caps one request", async () => {
    const items = Array.from(
      { length: BUDGET_BULK_CATEGORY_MAX + 1 },
      (_, i) => ({ id: `id-${i}`, category: "Groceries" }),
    );
    await expect(
      categorizeBudgetTransactions(ACTOR, items),
    ).rejects.toMatchObject({ code: "CATEGORIZE_TOO_MANY" });
  });
});

describe("budgetBulkCategoryFlow", () => {
  it("needs a selection of one kind", () => {
    expect(budgetBulkCategoryFlow([])).toBeNull();
    expect(
      budgetBulkCategoryFlow([{ flow: "expense" }, { flow: "expense" }]),
    ).toBe("expense");
    expect(
      budgetBulkCategoryFlow([{ flow: "expense" }, { flow: "income" }]),
    ).toBeNull();
  });
});
