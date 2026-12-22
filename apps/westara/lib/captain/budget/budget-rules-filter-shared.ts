/** Client-safe filter / sort helpers for the Autopilot rules list. */

import {
  type BudgetFlow,
  isBudgetAccountTransferCategory,
  isUncategorizedBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetRuleRow,
  findDuplicateBudgetRules,
  sortBudgetRulesByPriority,
} from "@/lib/captain/budget/budget-rules-shared";

export type BudgetRulesListSort =
  | "priority"
  | "lastApplied"
  | "payee"
  | "category"
  /** Most matches in the last 90 days first (Rules audit). */
  | "matches"
  /** Most not-applied matches first (Rules audit). */
  | "notApplied";

/** Per-rule counts the audit sorts read (from the 90-day analytics). */
export type BudgetRulesListAudit = Readonly<
  Record<string, { matches: number; notApplied: number }>
> | null;

export type BudgetRulesListFlowFilter = "all" | BudgetFlow;

export type BudgetRulesListFilter = {
  query: string;
  flow: BudgetRulesListFlowFilter;
  category: string | null;
  /** When true, only rules whose payee needle overlaps another rule. */
  overlapsOnly: boolean;
};

export const BUDGET_RULES_LIST_DEFAULT_FILTER: BudgetRulesListFilter = {
  query: "",
  flow: "all",
  category: null,
  overlapsOnly: false,
};

export function normalizeBudgetRulesSearchQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

export function filterBudgetRules(
  rules: BudgetRuleRow[],
  filter: BudgetRulesListFilter,
): BudgetRuleRow[] {
  const q = normalizeBudgetRulesSearchQuery(filter.query);
  const overlapIds = filter.overlapsOnly
    ? overlappingBudgetRuleIds(rules)
    : null;
  return rules.filter((rule) => {
    if (filter.flow !== "all" && rule.flow !== filter.flow) return false;
    if (filter.category != null && rule.category !== filter.category) {
      return false;
    }
    if (overlapIds && !overlapIds.has(rule.id)) return false;
    if (!q) return true;
    const haystack = [
      rule.payeeContains,
      rule.displayPayee,
      rule.category,
      rule.flow,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function sortBudgetRulesList(
  rules: BudgetRuleRow[],
  sort: BudgetRulesListSort,
  audit: BudgetRulesListAudit = null,
): BudgetRuleRow[] {
  if (sort === "matches" || sort === "notApplied") {
    const key = sort;
    // Unknown counts (a rule saved after the last read) sort last.
    const value = (rule: BudgetRuleRow) => audit?.[rule.id]?.[key] ?? -1;
    return [...rules].sort(
      (a, b) =>
        value(b) - value(a) ||
        a.payeeContains.localeCompare(b.payeeContains, undefined, {
          sensitivity: "base",
        }),
    );
  }
  if (sort === "priority") {
    return sortBudgetRulesByPriority(rules);
  }
  if (sort === "lastApplied") {
    return [...rules].sort((a, b) => {
      const aTime = a.lastAppliedAt ? new Date(a.lastAppliedAt).getTime() : 0;
      const bTime = b.lastAppliedAt ? new Date(b.lastAppliedAt).getTime() : 0;
      if (bTime !== aTime) return bTime - aTime;
      return (
        b.priority - a.priority ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    });
  }
  if (sort === "payee") {
    return [...rules].sort((a, b) => {
      const cmp = a.payeeContains.localeCompare(b.payeeContains, undefined, {
        sensitivity: "base",
      });
      if (cmp !== 0) return cmp;
      return b.priority - a.priority;
    });
  }
  return [...rules].sort((a, b) => {
    const cmp = a.category.localeCompare(b.category, undefined, {
      sensitivity: "base",
    });
    if (cmp !== 0) return cmp;
    return (
      a.payeeContains.localeCompare(b.payeeContains, undefined, {
        sensitivity: "base",
      }) || b.priority - a.priority
    );
  });
}

function isTeachingRuleCategory(category: string): boolean {
  return (
    !isBudgetAccountTransferCategory(category) &&
    !isUncategorizedBudgetCategory(category)
  );
}

/**
 * One if→then example from this household. Prefer a busy categorized payee.
 * Transfers and uncategorized lines do not teach what a rule does.
 */
export function pickBudgetRulesExample(input: {
  topPayees: readonly { payee: string; category: string }[];
  rules: readonly {
    payeeContains: string;
    category: string;
    lastAppliedAt?: string | null;
  }[];
}): { payee: string; category: string } | null {
  const teachingPayee = input.topPayees.find(
    (row) =>
      row.payee.trim().length > 0 && isTeachingRuleCategory(row.category),
  );
  if (teachingPayee) {
    return { payee: teachingPayee.payee, category: teachingPayee.category };
  }
  const teachingRule = [...input.rules]
    .filter(
      (row) =>
        row.payeeContains.trim().length > 0 &&
        isTeachingRuleCategory(row.category),
    )
    .sort((a, b) => {
      const aTime = a.lastAppliedAt ? Date.parse(a.lastAppliedAt) : 0;
      const bTime = b.lastAppliedAt ? Date.parse(b.lastAppliedAt) : 0;
      return bTime - aTime;
    })[0];
  if (teachingRule) {
    return {
      payee: teachingRule.payeeContains,
      category: teachingRule.category,
    };
  }
  const fallbackPayee = input.topPayees.find(
    (row) => row.payee.trim().length > 0,
  );
  if (fallbackPayee) {
    return { payee: fallbackPayee.payee, category: fallbackPayee.category };
  }
  const fallbackRule = input.rules.find(
    (row) => row.payeeContains.trim().length > 0,
  );
  if (!fallbackRule) return null;
  return {
    payee: fallbackRule.payeeContains,
    category: fallbackRule.category,
  };
}

const CATEGORY_LABEL_COLLATOR = {
  sensitivity: "base" as const,
  numeric: true,
};

/** Display-name order. Stored English ids are not the names captains read. */
export function sortBudgetRuleCategoriesByLabel(
  categories: readonly string[],
  label: (category: string) => string,
  locale?: string,
): string[] {
  return [...categories].sort((a, b) =>
    label(a).localeCompare(label(b), locale, CATEGORY_LABEL_COLLATOR),
  );
}

export function orderBudgetRuleGroupsByLabel<T extends { category: string }>(
  groups: readonly T[],
  label: (category: string) => string,
  locale?: string,
): T[] {
  return [...groups].sort((a, b) =>
    label(a.category).localeCompare(
      label(b.category),
      locale,
      CATEGORY_LABEL_COLLATOR,
    ),
  );
}

/** Adjacent runs of the same category. The list must already be category-sorted. */
export function groupBudgetRulesByCategory(
  rules: readonly BudgetRuleRow[],
): { category: string; rules: BudgetRuleRow[] }[] {
  const groups: { category: string; rules: BudgetRuleRow[] }[] = [];
  for (const rule of rules) {
    const last = groups[groups.length - 1];
    if (last && last.category === rule.category) {
      last.rules.push(rule);
    } else {
      groups.push({ category: rule.category, rules: [rule] });
    }
  }
  return groups;
}

export function filterAndSortBudgetRules(
  rules: BudgetRuleRow[],
  filter: BudgetRulesListFilter,
  sort: BudgetRulesListSort,
  audit: BudgetRulesListAudit = null,
): BudgetRuleRow[] {
  return sortBudgetRulesList(filterBudgetRules(rules, filter), sort, audit);
}

/**
 * Categories present on the rule list, optionally scoped to a flow so expense
 * chips only appear under Ausgabe and income under Einnahme.
 */
export function categoriesInBudgetRules(
  rules: BudgetRuleRow[],
  flow: BudgetRulesListFlowFilter = "all",
): string[] {
  return [...categoryCountsInBudgetRules(rules, flow).keys()].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
}

/** How many rules use each category under the optional flow scope. */
export function categoryCountsInBudgetRules(
  rules: BudgetRuleRow[],
  flow: BudgetRulesListFlowFilter = "all",
): Map<string, number> {
  const map = new Map<string, number>();
  for (const rule of rules) {
    if (!rule.category) continue;
    if (flow !== "all" && rule.flow !== flow) continue;
    map.set(rule.category, (map.get(rule.category) ?? 0) + 1);
  }
  return map;
}

/** sessionStorage key for Autopilot list filter/sort preferences. */
export const BUDGET_RULES_LIST_VIEW_STORAGE_KEY =
  "captain.budget.rules.list-view.v2";

export type BudgetRulesListViewState = {
  filter: BudgetRulesListFilter;
  sort: BudgetRulesListSort;
};

export function parseBudgetRulesListViewState(
  raw: string | null,
): BudgetRulesListViewState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BudgetRulesListViewState>;
    const filter = parsed.filter;
    const sort = parsed.sort;
    if (!filter || !sort) return null;
    if (
      typeof filter.query !== "string" ||
      (filter.flow !== "all" &&
        filter.flow !== "expense" &&
        filter.flow !== "income") ||
      (filter.category != null && typeof filter.category !== "string") ||
      (filter.overlapsOnly != null && typeof filter.overlapsOnly !== "boolean")
    ) {
      return null;
    }
    if (
      sort !== "priority" &&
      sort !== "lastApplied" &&
      sort !== "payee" &&
      sort !== "category" &&
      sort !== "matches" &&
      sort !== "notApplied"
    ) {
      return null;
    }
    return {
      filter: {
        query: filter.query,
        flow: filter.flow,
        category: filter.category ?? null,
        overlapsOnly: filter.overlapsOnly === true,
      },
      sort,
    };
  } catch {
    return null;
  }
}

/**
 * Stable client snapshot for useSyncExternalStore — must not allocate when
 * sessionStorage content is unchanged (React max-update-depth otherwise).
 */
let listViewSnapshotRaw: string | null | undefined;
let listViewSnapshot: BudgetRulesListViewState | null = null;

export function getBudgetRulesListViewClientSnapshot(): BudgetRulesListViewState | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(BUDGET_RULES_LIST_VIEW_STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (raw === listViewSnapshotRaw) return listViewSnapshot;
  listViewSnapshotRaw = raw;
  listViewSnapshot = parseBudgetRulesListViewState(raw);
  return listViewSnapshot;
}

/** SSR / first paint — no prefs until client hydrate. */
export function getBudgetRulesListViewServerSnapshot(): BudgetRulesListViewState | null {
  return null;
}

/** Keep the snapshot cache in sync after writes so later reads stay stable. */
export function rememberBudgetRulesListViewSnapshot(
  state: BudgetRulesListViewState,
): void {
  const raw = JSON.stringify({ filter: state.filter, sort: state.sort });
  listViewSnapshotRaw = raw;
  listViewSnapshot = state;
}

/** Test / reset only. */
export function resetBudgetRulesListViewSnapshotCacheForTests(): void {
  listViewSnapshotRaw = undefined;
  listViewSnapshot = null;
}

/** Drop a category selection that is not valid under the active flow filter. */
export function reconcileBudgetRulesCategoryFilter(
  rules: BudgetRuleRow[],
  filter: BudgetRulesListFilter,
): BudgetRulesListFilter {
  let next = filter;
  if (next.category != null) {
    const allowed = categoriesInBudgetRules(rules, next.flow);
    if (!allowed.includes(next.category)) {
      next = { ...next, category: null };
    }
  }
  if (next.overlapsOnly && overlappingBudgetRuleIds(rules).size === 0) {
    next = { ...next, overlapsOnly: false };
  }
  return next;
}

export function countOverlappingBudgetRules(
  rules: BudgetRuleRow[],
  ruleId: string,
): number {
  const rule = rules.find((row) => row.id === ruleId);
  if (!rule) return 0;
  return findDuplicateBudgetRules(rules, rule, ruleId).length;
}

/** Ids of rules whose payee needle overlaps at least one other rule. */
export function overlappingBudgetRuleIds(
  rules: readonly BudgetRuleRow[],
): Set<string> {
  const ids = new Set<string>();
  for (const rule of rules) {
    if (ids.has(rule.id)) continue;
    const dups = findDuplicateBudgetRules([...rules], rule, rule.id);
    if (dups.length === 0) continue;
    ids.add(rule.id);
    for (const dup of dups) ids.add(dup.id);
  }
  return ids;
}

export function budgetRulesListHasActiveFilters(
  filter: BudgetRulesListFilter,
): boolean {
  return (
    Boolean(normalizeBudgetRulesSearchQuery(filter.query)) ||
    filter.flow !== "all" ||
    filter.category != null ||
    filter.overlapsOnly === true
  );
}
