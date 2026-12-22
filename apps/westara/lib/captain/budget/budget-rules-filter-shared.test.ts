import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  BUDGET_RULES_LIST_VIEW_STORAGE_KEY,
  budgetRulesListHasActiveFilters,
  categoriesInBudgetRules,
  categoryCountsInBudgetRules,
  countOverlappingBudgetRules,
  filterAndSortBudgetRules,
  filterBudgetRules,
  getBudgetRulesListViewClientSnapshot,
  getBudgetRulesListViewServerSnapshot,
  groupBudgetRulesByCategory,
  orderBudgetRuleGroupsByLabel,
  overlappingBudgetRuleIds,
  parseBudgetRulesListViewState,
  pickBudgetRulesExample,
  reconcileBudgetRulesCategoryFilter,
  resetBudgetRulesListViewSnapshotCacheForTests,
  sortBudgetRuleCategoriesByLabel,
  sortBudgetRulesList,
} from "@/lib/captain/budget/budget-rules-filter-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

function rule(
  partial: Partial<BudgetRuleRow> &
    Pick<BudgetRuleRow, "id" | "payeeContains" | "category">,
): BudgetRuleRow {
  return {
    id: partial.id,
    payeeContains: partial.payeeContains,
    amountMin: partial.amountMin ?? null,
    amountMax: partial.amountMax ?? null,
    category: partial.category,
    displayPayee: partial.displayPayee ?? null,
    flow: partial.flow ?? "expense",
    priority: partial.priority ?? 100,
    lastAppliedAt: partial.lastAppliedAt ?? null,
    createdAt: partial.createdAt ?? "2026-01-01T00:00:00.000Z",
  };
}

const rules: BudgetRuleRow[] = [
  rule({
    id: "a",
    payeeContains: "rewe",
    category: "Groceries",
    priority: 50,
    lastAppliedAt: "2026-06-01T00:00:00.000Z",
  }),
  rule({
    id: "b",
    payeeContains: "netflix",
    category: "Entertainment & Sport",
    priority: 200,
    lastAppliedAt: "2026-07-01T00:00:00.000Z",
  }),
  rule({
    id: "c",
    payeeContains: "salary",
    category: "Salary",
    flow: "income",
    priority: 100,
  }),
];

describe("filterBudgetRules", () => {
  it("filters by query against payee and category", () => {
    expect(
      filterBudgetRules(rules, {
        query: "net",
        flow: "all",
        category: null,
        overlapsOnly: false,
      }).map((r) => r.id),
    ).toEqual(["b"]);
  });

  it("filters by display payee label", () => {
    const named = [
      rule({
        id: "d",
        payeeContains: "paypal",
        category: "Groceries",
        displayPayee: "Rewe",
      }),
    ];
    expect(
      filterBudgetRules(named, {
        query: "rewe",
        flow: "all",
        category: null,
        overlapsOnly: false,
      }).map((r) => r.id),
    ).toEqual(["d"]);
  });

  it("filters by flow and category", () => {
    expect(
      filterBudgetRules(rules, {
        query: "",
        flow: "income",
        category: null,
        overlapsOnly: false,
      }).map((r) => r.id),
    ).toEqual(["c"]);
  });
});

describe("sortBudgetRulesList", () => {
  it("sorts by priority", () => {
    expect(sortBudgetRulesList(rules, "priority").map((r) => r.id)).toEqual([
      "b",
      "c",
      "a",
    ]);
  });

  it("sorts by last applied", () => {
    expect(sortBudgetRulesList(rules, "lastApplied").map((r) => r.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
  });

  it("sorts by payee", () => {
    expect(sortBudgetRulesList(rules, "payee").map((r) => r.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
  });
  it("sorts by audit counts, unknown last", () => {
    const audit = {
      a: { matches: 3, notApplied: 0 },
      b: { matches: 9, notApplied: 2 },
    };
    expect(
      sortBudgetRulesList(rules, "matches", audit).map((r) => r.id),
    ).toEqual(["b", "a", "c"]);
    expect(
      sortBudgetRulesList(rules, "notApplied", audit).map((r) => r.id),
    ).toEqual(["b", "a", "c"]);
  });

  it("keeps the audit sorts when restoring the list view", () => {
    const raw = JSON.stringify({
      filter: { query: "", flow: "all", category: null, overlapsOnly: false },
      sort: "notApplied",
    });
    expect(parseBudgetRulesListViewState(raw)?.sort).toBe("notApplied");
  });
});

describe("pickBudgetRulesExample", () => {
  it("skips account transfers and uses the busiest real payee", () => {
    expect(
      pickBudgetRulesExample({
        topPayees: [
          { payee: "Person", category: "Account transfer" },
          { payee: "REWE", category: "Groceries" },
        ],
        rules: [{ payeeContains: "Lidl", category: "Groceries" }],
      }),
    ).toEqual({ payee: "REWE", category: "Groceries" });
  });

  it("skips uncategorized payees", () => {
    expect(
      pickBudgetRulesExample({
        topPayees: [
          { payee: "Person", category: "Other" },
          { payee: "REWE", category: "Groceries" },
        ],
        rules: [],
      }),
    ).toEqual({ payee: "REWE", category: "Groceries" });
  });

  it("prefers the most recently applied teaching rule", () => {
    expect(
      pickBudgetRulesExample({
        topPayees: [{ payee: "Person", category: "Account transfer" }],
        rules: [
          {
            payeeContains: "old shop",
            category: "Shopping",
            lastAppliedAt: "2026-01-01T00:00:00.000Z",
          },
          {
            payeeContains: "REWE",
            category: "Groceries",
            lastAppliedAt: "2026-08-01T00:00:00.000Z",
          },
        ],
      }),
    ).toEqual({ payee: "REWE", category: "Groceries" });
  });

  it("falls through to a non-transfer rule when every top payee is a transfer", () => {
    expect(
      pickBudgetRulesExample({
        topPayees: [{ payee: "Person", category: "Transfer" }],
        rules: [
          { payeeContains: "Person", category: "Account transfer" },
          { payeeContains: "Gehalt", category: "Salary" },
        ],
      }),
    ).toEqual({ payee: "Gehalt", category: "Salary" });
  });

  it("uses a transfer when nothing else exists", () => {
    expect(
      pickBudgetRulesExample({
        topPayees: [],
        rules: [{ payeeContains: "Person", category: "Account transfer" }],
      }),
    ).toEqual({ payee: "Person", category: "Account transfer" });
  });

  it("returns null when there is no payee", () => {
    expect(pickBudgetRulesExample({ topPayees: [], rules: [] })).toBeNull();
  });
});

const deCategoryLabel = (category: string) =>
  ({
    "Entertainment & Sport": "Freizeit & Sport",
    Groceries: "Lebensmittel",
    Salary: "Gehalt",
    "Account transfer": "Kontotransfer",
    Subscriptions: "Abos",
  })[category] ?? category;

describe("sortBudgetRuleCategoriesByLabel", () => {
  it("sorts by the translated name, not the stored English id", () => {
    expect(
      sortBudgetRuleCategoriesByLabel(
        ["Account transfer", "Groceries", "Subscriptions"],
        deCategoryLabel,
        "de",
      ),
    ).toEqual(["Subscriptions", "Account transfer", "Groceries"]);
  });
});

describe("orderBudgetRuleGroupsByLabel", () => {
  it("reorders groups by label and keeps the rules inside each group", () => {
    const grouped = groupBudgetRulesByCategory(
      sortBudgetRulesList(rules, "category"),
    );
    expect(
      orderBudgetRuleGroupsByLabel(grouped, deCategoryLabel, "de").map(
        (group) => ({
          category: group.category,
          ids: group.rules.map((rule) => rule.id),
        }),
      ),
    ).toEqual([
      { category: "Entertainment & Sport", ids: ["b"] },
      { category: "Salary", ids: ["c"] },
      { category: "Groceries", ids: ["a"] },
    ]);
  });
});

describe("groupBudgetRulesByCategory", () => {
  it("keeps adjacent rules with the same category together", () => {
    const sorted = sortBudgetRulesList(rules, "category");
    expect(
      groupBudgetRulesByCategory(sorted).map((group) => ({
        category: group.category,
        ids: group.rules.map((rule) => rule.id),
      })),
    ).toEqual([
      { category: "Entertainment & Sport", ids: ["b"] },
      { category: "Groceries", ids: ["a"] },
      { category: "Salary", ids: ["c"] },
    ]);
  });
});

describe("filterAndSortBudgetRules", () => {
  it("combines filter and sort", () => {
    const view = filterAndSortBudgetRules(
      rules,
      { query: "", flow: "expense", category: null, overlapsOnly: false },
      "payee",
    );
    expect(view.map((r) => r.id)).toEqual(["b", "a"]);
  });
});

describe("categoriesInBudgetRules", () => {
  it("returns unique sorted categories", () => {
    expect(categoriesInBudgetRules(rules)).toEqual([
      "Entertainment & Sport",
      "Groceries",
      "Salary",
    ]);
  });

  it("scopes categories to expense or income flow", () => {
    expect(categoriesInBudgetRules(rules, "expense")).toEqual([
      "Entertainment & Sport",
      "Groceries",
    ]);
    expect(categoriesInBudgetRules(rules, "income")).toEqual(["Salary"]);
  });
});

describe("reconcileBudgetRulesCategoryFilter", () => {
  it("clears category when it is not valid for the active flow", () => {
    const next = reconcileBudgetRulesCategoryFilter(rules, {
      query: "",
      flow: "income",
      category: "Groceries",
      overlapsOnly: false,
    });
    expect(next.category).toBeNull();
  });

  it("keeps category when it belongs to the active flow", () => {
    const next = reconcileBudgetRulesCategoryFilter(rules, {
      query: "",
      flow: "expense",
      category: "Groceries",
      overlapsOnly: false,
    });
    expect(next.category).toBe("Groceries");
  });

  it("clears overlapsOnly when no needles overlap", () => {
    const next = reconcileBudgetRulesCategoryFilter(rules, {
      query: "",
      flow: "all",
      category: null,
      overlapsOnly: true,
    });
    expect(next.overlapsOnly).toBe(false);
  });
});

describe("countOverlappingBudgetRules", () => {
  it("counts payee-pattern conflicts", () => {
    const overlapping = [
      rule({ id: "1", payeeContains: "rewe", category: "Groceries" }),
      rule({ id: "2", payeeContains: "rewe markt", category: "Groceries" }),
      rule({
        id: "3",
        payeeContains: "netflix",
        category: "Entertainment & Sport",
      }),
    ];
    expect(countOverlappingBudgetRules(overlapping, "1")).toBe(1);
    expect(countOverlappingBudgetRules(overlapping, "3")).toBe(0);
  });
});

describe("overlappingBudgetRuleIds", () => {
  it("collects every rule whose needle overlaps another", () => {
    const overlapping = [
      rule({ id: "1", payeeContains: "rewe", category: "Groceries" }),
      rule({ id: "2", payeeContains: "rewe markt", category: "Groceries" }),
      rule({
        id: "3",
        payeeContains: "netflix",
        category: "Entertainment & Sport",
      }),
    ];
    expect([...overlappingBudgetRuleIds(overlapping)].sort()).toEqual([
      "1",
      "2",
    ]);
  });
});

describe("filterBudgetRules overlapsOnly", () => {
  it("keeps only overlapping needles", () => {
    const overlapping = [
      rule({ id: "1", payeeContains: "rewe", category: "Groceries" }),
      rule({ id: "2", payeeContains: "rewe markt", category: "Groceries" }),
      rule({
        id: "3",
        payeeContains: "netflix",
        category: "Entertainment & Sport",
      }),
    ];
    expect(
      filterBudgetRules(overlapping, {
        query: "",
        flow: "all",
        category: null,
        overlapsOnly: true,
      }).map((r) => r.id),
    ).toEqual(["1", "2"]);
  });
});

describe("budgetRulesListHasActiveFilters", () => {
  it("detects active filters", () => {
    expect(
      budgetRulesListHasActiveFilters({
        query: "",
        flow: "all",
        category: null,
        overlapsOnly: false,
      }),
    ).toBe(false);
    expect(
      budgetRulesListHasActiveFilters({
        query: "rewe",
        flow: "all",
        category: null,
        overlapsOnly: false,
      }),
    ).toBe(true);
    expect(
      budgetRulesListHasActiveFilters({
        query: "",
        flow: "all",
        category: null,
        overlapsOnly: true,
      }),
    ).toBe(true);
  });
});

describe("categoryCountsInBudgetRules", () => {
  it("counts rules per category under flow", () => {
    const counts = categoryCountsInBudgetRules(rules, "expense");
    expect(counts.get("Groceries")).toBe(1);
    expect(counts.get("Entertainment & Sport")).toBe(1);
    expect(counts.has("Salary")).toBe(false);
  });
});

describe("budget rules list view useSyncExternalStore snapshots", () => {
  beforeEach(() => {
    resetBudgetRulesListViewSnapshotCacheForTests();
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    });
  });

  it("returns a stable reference when sessionStorage is unchanged", () => {
    const payload = JSON.stringify({
      filter: { query: "", flow: "all", category: null },
      sort: "priority",
    });
    sessionStorage.setItem(BUDGET_RULES_LIST_VIEW_STORAGE_KEY, payload);

    const a = getBudgetRulesListViewClientSnapshot();
    const b = getBudgetRulesListViewClientSnapshot();
    expect(a).not.toBeNull();
    expect(a).toBe(b);
    expect(getBudgetRulesListViewServerSnapshot()).toBeNull();
  });
});

describe("parseBudgetRulesListViewState", () => {
  it("parses valid payload and rejects garbage", () => {
    const ok = parseBudgetRulesListViewState(
      JSON.stringify({
        filter: {
          query: "rewe",
          flow: "expense",
          category: null,
        },
        sort: "payee",
      }),
    );
    expect(ok?.sort).toBe("payee");
    expect(ok?.filter.flow).toBe("expense");
    expect(parseBudgetRulesListViewState("{nope}")).toBeNull();
    expect(parseBudgetRulesListViewState(null)).toBeNull();
  });

  it("accepts legacy payloads that still include status", () => {
    const ok = parseBudgetRulesListViewState(
      JSON.stringify({
        filter: {
          query: "",
          flow: "all",
          category: "Groceries",
          status: "neverApplied",
        },
        sort: "priority",
      }),
    );
    expect(ok?.filter).toEqual({
      query: "",
      flow: "all",
      category: "Groceries",
      overlapsOnly: false,
    });
  });

  it("persists overlapsOnly", () => {
    const ok = parseBudgetRulesListViewState(
      JSON.stringify({
        filter: {
          query: "",
          flow: "all",
          category: null,
          overlapsOnly: true,
        },
        sort: "priority",
      }),
    );
    expect(ok?.filter.overlapsOnly).toBe(true);
  });
});
