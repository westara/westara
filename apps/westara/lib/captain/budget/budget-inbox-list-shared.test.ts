import { describe, expect, it } from "vitest";

import {
  applyBudgetInboxRowSeed,
  applyBudgetInboxScopedSeed,
  type BudgetInboxScopedList,
  budgetInboxCategoryScopedMatchesSeed,
  budgetInboxScopedCacheKey,
  budgetInboxSignedTotal,
  countBudgetInboxAccountTransfers,
  filterBudgetInboxByCategory,
  filterBudgetTransactionsByView,
  formatBudgetInboxDayHeading,
  groupBudgetInboxRowsByDay,
  mergeBudgetInboxRow,
  mergeBudgetInboxSplitGroup,
  mergeSavedRowIntoScopedCache,
  mergeSavedSplitGroupIntoScopedCache,
  resolveBudgetInboxScopedList,
  resolveBudgetInboxTitleKind,
  seedScopedCacheIfAbsent,
} from "@/lib/captain/budget/budget-inbox-list-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

function row(
  partial: Partial<BudgetTransactionRow> & Pick<BudgetTransactionRow, "id">,
): BudgetTransactionRow {
  return {
    date: "2026-03-15",
    payee: "Cafe",
    amount: 12,
    flow: "expense",
    category: "Dining",
    notes: null,
    accountId: "acct-1",
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: "2026-03-15T10:00:00.000Z",
    updatedAt: "2026-03-15T10:00:00.000Z",
    ...partial,
  };
}

describe("budgetInboxCategoryScopedMatchesSeed", () => {
  it("requires matching category and rows", () => {
    expect(
      budgetInboxCategoryScopedMatchesSeed(
        { category: "Dining", rows: [], hasMore: false, nextCursor: null },
        "Dining",
      ),
    ).toBe(true);
    expect(
      budgetInboxCategoryScopedMatchesSeed(
        { category: "Dining", rows: [], hasMore: false, nextCursor: null },
        "Groceries",
      ),
    ).toBe(false);
    expect(budgetInboxCategoryScopedMatchesSeed(null, "Dining")).toBe(false);
  });
});

describe("mergeBudgetInboxRow", () => {
  const existing = row({ id: "tx-1", payee: "Old" });

  it("inserts a new in-period row", () => {
    const saved = row({ id: "tx-2", payee: "New" });
    expect(
      mergeBudgetInboxRow([existing], saved, { year: 2026, month: 3 }),
    ).toEqual([existing, saved]);
  });

  it("replaces an existing row", () => {
    const saved = row({ id: "tx-1", payee: "Updated" });
    expect(
      mergeBudgetInboxRow([existing], saved, { year: 2026, month: 3 }),
    ).toEqual([saved]);
  });

  it("drops a row that left the viewed month", () => {
    const saved = row({ id: "tx-1", date: "2026-02-01" });
    expect(
      mergeBudgetInboxRow([existing], saved, { year: 2026, month: 3 }),
    ).toEqual([]);
  });

  it("keeps other-month rows in year-all", () => {
    const saved = row({ id: "tx-2", date: "2026-02-01" });
    expect(
      mergeBudgetInboxRow([existing], saved, { year: 2026, month: "all" }),
    ).toEqual([existing, saved]);
  });

  it("drops a reconciled twin from the inbox list", () => {
    const saved = row({
      id: "tx-1",
      cleared: true,
      importHash: "bankcsv:1",
    });
    expect(
      mergeBudgetInboxRow([existing], saved, { year: 2026, month: 3 }),
    ).toEqual([]);
  });

  it("drops a row that left the enforced category", () => {
    const saved = row({ id: "tx-1", category: "Groceries" });
    expect(
      mergeBudgetInboxRow([existing], saved, {
        year: 2026,
        month: 3,
        enforceCategory: "Dining",
      }),
    ).toEqual([]);
  });

  it("drops a split identity from the inbox merge", () => {
    const saved = row({
      id: "tx-1",
      category: "Other",
      splitRole: "identity",
      splitLegCount: 3,
    });
    expect(
      mergeBudgetInboxRow([existing], saved, {
        year: 2026,
        month: 3,
        enforceCategory: "Dining",
      }),
    ).toEqual([]);
  });

  it("keeps a matching split leg under a category filter", () => {
    const saved = row({
      id: "leg-1",
      category: "Dining",
      splitRole: "leg",
      splitParentId: "tx-parent",
      splitLegCount: 2,
    });
    expect(
      mergeBudgetInboxRow([], saved, {
        year: 2026,
        month: 3,
        enforceCategory: "Dining",
      }),
    ).toEqual([saved]);
  });

  it("drops a row that left the enforced account", () => {
    const saved = row({ id: "tx-1", accountId: "acct-2" });
    expect(
      mergeBudgetInboxRow([existing], saved, {
        year: 2026,
        month: 3,
        enforceAccountId: "acct-1",
      }),
    ).toEqual([]);
  });

  it("replaces a lump with split legs and restores identity on unsplit", () => {
    const identity = row({
      id: "tx-amazon",
      payee: "Amazon",
      amount: 87.43,
      category: "Other",
      splitRole: "identity",
    });
    const groceries = row({
      id: "leg-1",
      payee: "Amazon",
      amount: 40,
      category: "Groceries",
      splitRole: "leg",
      splitParentId: "tx-amazon",
    });
    const clothing = row({
      id: "leg-2",
      payee: "Amazon",
      amount: 47.43,
      category: "Clothing",
      splitRole: "leg",
      splitParentId: "tx-amazon",
    });
    const afterSplit = mergeBudgetInboxSplitGroup(
      [identity],
      { identity, legs: [groceries, clothing] },
      { year: 2026, month: 3 },
    );
    expect(afterSplit.map((item) => item.id)).toEqual(["leg-1", "leg-2"]);
    const unsplit = row({
      id: "tx-amazon",
      payee: "Amazon",
      amount: 87.43,
      category: "Other",
    });
    expect(
      mergeBudgetInboxSplitGroup(
        afterSplit,
        { identity: unsplit, legs: [] },
        { year: 2026, month: 3 },
      ),
    ).toEqual([unsplit]);
  });
});

describe("applyBudgetInboxRowSeed", () => {
  const stale = row({
    id: "tx-1",
    payee: "Old",
    updatedAt: "2026-03-15T10:00:00.000Z",
  });
  const saved = row({
    id: "tx-1",
    payee: "Weekly groceries",
    updatedAt: "2026-03-15T10:00:05.000Z",
  });

  it("keeps a just-saved payee when the refresh seed is older", () => {
    expect(applyBudgetInboxRowSeed([stale], [saved])).toEqual([saved]);
  });

  it("keeps a just-saved payee when the seed hid the envelope field", () => {
    const hidden = row({
      id: "tx-1",
      payee: "",
      updatedAt: "2026-03-15T10:00:06.000Z",
    });
    expect(applyBudgetInboxRowSeed([hidden], [saved])).toEqual([saved]);
  });

  it("takes the seed when it is the same write", () => {
    expect(applyBudgetInboxRowSeed([saved], [saved])).toEqual([saved]);
  });

  it("keeps offline temp rows that are not in the seed", () => {
    const temp = row({
      id: "temp-1",
      payee: "Queued",
    });
    expect(applyBudgetInboxRowSeed([stale], [stale, temp])).toEqual([
      stale,
      temp,
    ]);
  });

  it("keeps a just-saved payee when local prev is still stale", () => {
    expect(applyBudgetInboxRowSeed([stale], [stale], [saved])).toEqual([saved]);
  });

  it("keeps a just-saved payee when timestamps match and text differs", () => {
    const sameStamp = row({
      id: "tx-1",
      payee: "World Vision Deutschland",
      updatedAt: saved.updatedAt,
    });
    expect(applyBudgetInboxRowSeed([sameStamp], [saved])).toEqual([saved]);
  });
});

describe("applyBudgetInboxScopedSeed", () => {
  const dining = row({
    id: "tx-1",
    category: "Dining",
    payee: "Cafe",
    updatedAt: "2026-03-15T10:00:00.000Z",
  });
  const groceries = row({
    id: "tx-1",
    category: "Groceries",
    payee: "Cafe",
    updatedAt: "2026-03-15T10:00:05.000Z",
  });
  const otherDining = row({ id: "tx-2", category: "Dining", payee: "Bistro" });
  const merge = {
    year: 2026,
    month: "all" as const,
    enforceAccountId: "acct-1" as string | null,
  };

  it("drops a recategorized booking from a stale source seed", () => {
    expect(
      applyBudgetInboxScopedSeed([dining, otherDining], [], [groceries], {
        ...merge,
        enforceCategory: "Dining",
      }),
    ).toEqual([otherDining]);
  });

  it("inserts a recategorized booking into a dest seed that missed it", () => {
    const destSeed = row({
      id: "tx-3",
      category: "Groceries",
      payee: "Market",
    });
    expect(
      applyBudgetInboxScopedSeed([destSeed], [], [groceries], {
        ...merge,
        enforceCategory: "Groceries",
      }),
    ).toEqual([destSeed, groceries]);
  });

  it("does not resurrect a recategorize from a stale source fetch", () => {
    expect(
      applyBudgetInboxScopedSeed(
        [dining, otherDining],
        [otherDining],
        [groceries],
        {
          ...merge,
          enforceCategory: "Dining",
        },
      ),
    ).toEqual([otherDining]);
  });

  it("keeps only matching split legs from overlay on a scoped seed", () => {
    const lump = row({ id: "tx-a", category: "Other", payee: "Amazon" });
    const identity = row({
      id: "tx-a",
      category: "Other",
      payee: "Amazon",
      splitRole: "identity",
      splitLegCount: 2,
    });
    const diningLeg = row({
      id: "leg-d",
      category: "Dining",
      payee: "Amazon",
      splitRole: "leg",
      splitParentId: "tx-a",
    });
    const grocLeg = row({
      id: "leg-g",
      category: "Groceries",
      payee: "Amazon",
      splitRole: "leg",
      splitParentId: "tx-a",
    });
    expect(
      applyBudgetInboxScopedSeed(
        [lump, otherDining],
        [],
        [identity, diningLeg, grocLeg],
        { ...merge, enforceCategory: "Dining" },
      ).map((item) => item.id),
    ).toEqual(["tx-2", "leg-d"]);
  });
});

describe("Year-All scoped category cache", () => {
  const diningRow = row({ id: "tx-1", category: "Dining" });
  const groceriesRow = row({
    id: "tx-1",
    category: "Groceries",
    updatedAt: "2026-03-15T10:00:05.000Z",
  });
  const sibling = row({ id: "tx-2", category: "Dining", payee: "Bistro" });
  const destSibling = row({
    id: "tx-3",
    category: "Groceries",
    payee: "Market",
  });

  function list(
    category: string,
    rows: BudgetTransactionRow[],
  ): BudgetInboxScopedList {
    return {
      category,
      year: 2026,
      rows,
      hasMore: false,
      nextCursor: null,
    };
  }

  it("moves a saved booking from the source list into a cached dest", () => {
    const cache = new Map<string, BudgetInboxScopedList>([
      [
        budgetInboxScopedCacheKey(2026, "Dining"),
        list("Dining", [diningRow, sibling]),
      ],
      [
        budgetInboxScopedCacheKey(2026, "Groceries"),
        list("Groceries", [destSibling]),
      ],
    ]);
    const next = mergeSavedRowIntoScopedCache(cache, groceriesRow, {
      year: 2026,
      month: "all",
      enforceAccountId: "acct-1",
    });
    expect(next.get(budgetInboxScopedCacheKey(2026, "Dining"))?.rows).toEqual([
      sibling,
    ]);
    expect(
      next.get(budgetInboxScopedCacheKey(2026, "Groceries"))?.rows,
    ).toEqual([destSibling, groceriesRow]);
  });

  it("does not invent an incomplete dest list when that category is uncached", () => {
    const cache = new Map<string, BudgetInboxScopedList>([
      [budgetInboxScopedCacheKey(2026, "Dining"), list("Dining", [diningRow])],
    ]);
    const next = mergeSavedRowIntoScopedCache(cache, groceriesRow, {
      year: 2026,
      month: "all",
    });
    expect(next.has(budgetInboxScopedCacheKey(2026, "Groceries"))).toBe(false);
    expect(next.get(budgetInboxScopedCacheKey(2026, "Dining"))?.rows).toEqual(
      [],
    );
  });

  it("keeps a live cache over a later SSR seed", () => {
    const live = list("Dining", [sibling]);
    const cache = new Map<string, BudgetInboxScopedList>([
      [budgetInboxScopedCacheKey(2026, "Dining"), live],
    ]);
    expect(seedScopedCacheIfAbsent(cache, list("Dining", [diningRow]))).toBe(
      cache,
    );
    expect(
      resolveBudgetInboxScopedList({
        cache,
        year: 2026,
        category: "Dining",
        ssrSeed: {
          category: "Dining",
          rows: [diningRow],
          hasMore: false,
          nextCursor: null,
        },
        allowSsrSeed: false,
      }).list?.rows,
    ).toEqual([sibling]);
  });

  it("ignores SSR after a local write when the category is uncached", () => {
    expect(
      resolveBudgetInboxScopedList({
        cache: new Map(),
        year: 2026,
        category: "Dining",
        ssrSeed: {
          category: "Dining",
          rows: [diningRow],
          hasMore: false,
          nextCursor: null,
        },
        allowSsrSeed: false,
      }),
    ).toEqual({ list: null, loading: true });
  });

  it("drops a recategorized row even when a scoped fetch kept it", () => {
    expect(
      filterBudgetInboxByCategory([groceriesRow, sibling], "Dining"),
    ).toEqual([sibling]);
  });

  it("matches legacy account-transfer labels", () => {
    const legacy = row({ id: "legacy", category: "Transfer" });
    const canonical = row({ id: "canonical", category: "Account transfer" });
    expect(
      filterBudgetInboxByCategory(
        [legacy, canonical, groceriesRow],
        "Account transfer",
      ),
    ).toEqual([legacy, canonical]);
  });

  it("places split legs onto cached category lists", () => {
    const lump = row({ id: "tx-a", category: "Other", payee: "Amazon" });
    const identity = row({
      id: "tx-a",
      category: "Other",
      payee: "Amazon",
      splitRole: "identity",
      splitLegCount: 2,
    });
    const diningLeg = row({
      id: "leg-d",
      category: "Dining",
      payee: "Amazon",
      splitRole: "leg",
      splitParentId: "tx-a",
    });
    const grocLeg = row({
      id: "leg-g",
      category: "Groceries",
      payee: "Amazon",
      splitRole: "leg",
      splitParentId: "tx-a",
    });
    const cache = new Map<string, BudgetInboxScopedList>([
      [budgetInboxScopedCacheKey(2026, "Other"), list("Other", [lump])],
      [budgetInboxScopedCacheKey(2026, "Dining"), list("Dining", [sibling])],
      [
        budgetInboxScopedCacheKey(2026, "Groceries"),
        list("Groceries", [destSibling]),
      ],
    ]);
    const next = mergeSavedSplitGroupIntoScopedCache(
      cache,
      identity,
      [diningLeg, grocLeg],
      { year: 2026, month: "all" },
    );
    expect(next.get(budgetInboxScopedCacheKey(2026, "Other"))?.rows).toEqual(
      [],
    );
    expect(next.get(budgetInboxScopedCacheKey(2026, "Dining"))?.rows).toEqual([
      sibling,
      diningLeg,
    ]);
    expect(
      next.get(budgetInboxScopedCacheKey(2026, "Groceries"))?.rows,
    ).toEqual([destSibling, grocLeg]);
  });
});

describe("filterBudgetTransactionsByView", () => {
  const income = row({ id: "in-1", flow: "income", category: "Salary" });
  const expense = row({ id: "ex-1", flow: "expense", category: "Dining" });
  const extra = row({ id: "ex-2", flow: "expense", category: "Groceries" });

  it("returns all rows when no view filter is on", () => {
    expect(
      filterBudgetTransactionsByView([income, expense], { flowFilter: "all" }),
    ).toEqual([income, expense]);
  });

  it("hides cleared hashed drops from the inbox", () => {
    const drop = row({
      id: "drop-1",
      cleared: true,
      importHash: "reconcile:drop:pair-1",
    });
    expect(
      filterBudgetTransactionsByView([income, expense, drop], {
        flowFilter: "all",
      }),
    ).toEqual([income, expense]);
  });

  it("keeps only income or expense", () => {
    expect(
      filterBudgetTransactionsByView([income, expense], {
        flowFilter: "income",
      }),
    ).toEqual([income]);
    expect(
      filterBudgetTransactionsByView([income, expense], {
        flowFilter: "expense",
      }),
    ).toEqual([expense]);
  });

  it("keeps account transfers on Alle and drops them from income and expense", () => {
    const transferOut = row({
      id: "xfer-out",
      flow: "expense",
      category: "Account transfer",
    });
    const transferIn = row({
      id: "xfer-in",
      flow: "income",
      category: "Transfer",
    });
    const rows = [income, expense, transferOut, transferIn];
    expect(filterBudgetTransactionsByView(rows, { flowFilter: "all" })).toEqual(
      rows,
    );
    expect(
      filterBudgetTransactionsByView(rows, { flowFilter: "expense" }),
    ).toEqual([expense]);
    expect(
      filterBudgetTransactionsByView(rows, { flowFilter: "income" }),
    ).toEqual([income]);
    expect(countBudgetInboxAccountTransfers(rows)).toBe(2);
  });

  it("names the inbox after Kontotransfer when that category is selected", () => {
    expect(
      resolveBudgetInboxTitleKind({
        flowFilter: "all",
        category: "Account transfer",
      }),
    ).toBe("transfer");
    expect(
      resolveBudgetInboxTitleKind({
        flowFilter: "expense",
        category: "Account transfer",
      }),
    ).toBe("transfer");
  });

  it("separates income Other from expense Other", () => {
    const incomeOther = row({
      id: "in-other",
      flow: "income",
      category: "Other",
    });
    const expenseOther = row({
      id: "ex-other",
      flow: "expense",
      category: "Other",
    });
    const both = [incomeOther, expenseOther];
    expect(
      filterBudgetTransactionsByView(both, { flowFilter: "income" }),
    ).toEqual([incomeOther]);
    expect(
      filterBudgetTransactionsByView(both, { flowFilter: "expense" }),
    ).toEqual([expenseOther]);
  });

  it("names the inbox after the active flow chip", () => {
    expect(resolveBudgetInboxTitleKind({ flowFilter: "all" })).toBe("all");
    expect(resolveBudgetInboxTitleKind({ flowFilter: "income" })).toBe(
      "income",
    );
    expect(resolveBudgetInboxTitleKind({ flowFilter: "expense" })).toBe(
      "expense",
    );
    expect(
      resolveBudgetInboxTitleKind({ flowFilter: "all", offPlanOnly: true }),
    ).toBe("offPlan");
    expect(
      resolveBudgetInboxTitleKind({
        flowFilter: "income",
        offPlanOnly: true,
      }),
    ).toBe("income");
  });

  it("keeps only off-plan categories when Abweichung is on", () => {
    expect(
      filterBudgetTransactionsByView([income, expense, extra], {
        flowFilter: "all",
        offPlanOnly: true,
        offPlanCategories: new Set(["Dining"]),
      }),
    ).toEqual([expense]);
  });

  it("keeps off-plan split legs and hides the identity row", () => {
    const identity = row({
      id: "split-off",
      category: "Other",
      splitRole: "identity",
      splitLegCount: 2,
      splitLegCategories: ["Dining", "Groceries"],
    });
    const offPlanLeg = row({
      id: "leg-dining",
      category: "Dining",
      splitRole: "leg",
      splitParentId: "split-off",
      splitLegCount: 2,
    });
    const onPlanLeg = row({
      id: "leg-groc",
      category: "Groceries",
      splitRole: "leg",
      splitParentId: "split-off",
      splitLegCount: 2,
    });
    expect(
      filterBudgetTransactionsByView(
        [expense, identity, offPlanLeg, onPlanLeg],
        {
          flowFilter: "all",
          offPlanOnly: true,
          offPlanCategories: new Set(["Dining"]),
        },
      ),
    ).toEqual([expense, offPlanLeg]);
  });
});

describe("budgetInboxSignedTotal", () => {
  const rows = [
    { amount: 77.26, category: "Groceries", flow: "expense" as const },
    { amount: 180, category: "Misc", flow: "income" as const },
    { amount: 15083.32, category: "Account transfer", flow: "income" as const },
  ];

  it("leaves own-account transfers out of the sum and counts them", () => {
    const result = budgetInboxSignedTotal(rows, { includeTransfers: false });
    expect(result.total).toBeCloseTo(102.74, 2);
    expect(result.excludedTransferCount).toBe(1);
  });

  it("sums transfers when the list is the transfer category", () => {
    const result = budgetInboxSignedTotal(rows, { includeTransfers: true });
    expect(result.total).toBeCloseTo(15186.06, 2);
    expect(result.excludedTransferCount).toBe(0);
  });
});

describe("groupBudgetInboxRowsByDay", () => {
  const row = (
    date: string,
    amount: number,
    flow: "income" | "expense",
    category = "food",
  ) => ({ date, amount, flow, category });

  it("groups consecutive days and totals each without transfers", () => {
    const groups = groupBudgetInboxRowsByDay(
      [
        row("2026-12-07", 77.26, "expense"),
        row("2026-12-07", 212.1, "expense"),
        row("2026-12-07", 500, "expense", "Account transfer"),
        row("2026-12-04", 100, "income", "salary"),
      ],
      { includeTransfers: false },
    );
    expect(groups.map((group) => group.date)).toEqual([
      "2026-12-07",
      "2026-12-04",
    ]);
    expect(groups[0]?.rows).toHaveLength(3);
    expect(groups[0]?.total).toBeCloseTo(-289.36);
    expect(groups[1]?.total).toBe(100);
  });

  it("keeps list order and a blank day for unreadable dates", () => {
    const groups = groupBudgetInboxRowsByDay(
      [
        row("2026-12-01", 1, "expense"),
        row("", 2, "expense"),
        row("2026-12-01", 3, "expense"),
      ],
      { includeTransfers: true },
    );
    expect(groups.map((group) => group.date)).toEqual([
      "2026-12-01",
      "",
      "2026-12-01",
    ]);
  });

  it("returns nothing for an empty list", () => {
    expect(groupBudgetInboxRowsByDay([], { includeTransfers: false })).toEqual(
      [],
    );
  });
});

describe("formatBudgetInboxDayHeading", () => {
  it("names the weekday, day and month in the locale, without a timezone shift", () => {
    expect(formatBudgetInboxDayHeading("2026-12-07", "en-GB")).toBe(
      "Mon 7 Dec",
    );
    expect(formatBudgetInboxDayHeading("2026-12-07", "de-DE")).toBe(
      "Mo., 7. Dez.",
    );
  });

  it("is empty for an unreadable date", () => {
    expect(formatBudgetInboxDayHeading("", "en-GB")).toBe("");
    expect(formatBudgetInboxDayHeading("7.12.", "en-GB")).toBe("");
  });
});
