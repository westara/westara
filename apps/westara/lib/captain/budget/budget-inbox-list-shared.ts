/** Pure list merge / seed checks for the Actuals inbox. */

import {
  isBudgetAccountTransferCategory,
  isUncategorizedBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import type { CategorySummaryFlowFilter } from "@/lib/captain/budget/budget-category-summary-shared";
import {
  type BudgetSpendMonth,
  isBudgetSpendMonthAll,
} from "@/lib/captain/budget/budget-period-shared";
import { budgetTransactionIsSplitIdentity } from "@/lib/captain/budget/budget-split-shared";
import {
  type BudgetCategoryScopedTransactions,
  type BudgetTransactionRow,
  budgetTransactionIsInboxHidden,
  isBudgetTransactionTempId,
  periodFromBudgetTransactionDate,
} from "@/lib/captain/budget/budget-transactions-shared";

/** Off-plan uses leg categories on identity rows — leftover identity.category is not truth. */
export function budgetInboxRowMatchesOffPlan(
  row: Pick<
    BudgetTransactionRow,
    "splitRole" | "category" | "splitLegCategories"
  >,
  offPlanCategories: ReadonlySet<string>,
): boolean {
  if (budgetTransactionIsSplitIdentity(row)) {
    return (row.splitLegCategories ?? []).some((category) =>
      offPlanCategories.has(category),
    );
  }
  return offPlanCategories.has(row.category);
}

export function budgetInboxCategoryScopedMatchesSeed(
  seed: BudgetCategoryScopedTransactions | null | undefined,
  category: string | null | undefined,
): seed is BudgetCategoryScopedTransactions {
  return Boolean(
    seed && category && seed.category === category && Array.isArray(seed.rows),
  );
}

/**
 * Apply the shared Actuals view (section + optional off-plan) to inbox rows
 * so the list matches the category table.
 */
export function filterBudgetTransactionsByView(
  rows: readonly BudgetTransactionRow[],
  options: {
    flowFilter?: CategorySummaryFlowFilter;
    offPlanOnly?: boolean;
    offPlanCategories?: ReadonlySet<string>;
  },
): BudgetTransactionRow[] {
  const flow = options.flowFilter ?? "all";
  const offPlanOnly = Boolean(options.offPlanOnly);
  return rows.filter((row) => {
    if (budgetTransactionIsInboxHidden(row)) return false;
    // Einnahmen / Ausgaben are the budget. Transfers stay on Alle.
    if (flow !== "all" && isBudgetAccountTransferCategory(row.category)) {
      return false;
    }
    if (flow !== "all" && row.flow !== flow) return false;
    if (
      offPlanOnly &&
      !budgetInboxRowMatchesOffPlan(row, options.offPlanCategories ?? new Set())
    ) {
      return false;
    }
    return true;
  });
}

export type BudgetInboxTitleKind =
  | "all"
  | "income"
  | "expense"
  | "offPlan"
  | "transfer";

/** Inbox H1 follows the view chips — Alle stays “Transactions”. */
export function resolveBudgetInboxTitleKind(options: {
  flowFilter?: CategorySummaryFlowFilter;
  offPlanOnly?: boolean;
  category?: string | null;
}): BudgetInboxTitleKind {
  if (options.category && isBudgetAccountTransferCategory(options.category)) {
    return "transfer";
  }
  if (options.flowFilter === "income") return "income";
  if (options.flowFilter === "expense") return "expense";
  if (options.offPlanOnly) return "offPlan";
  return "all";
}

/**
 * Signed total of listed bookings (income +, expense −). Own-account
 * transfers net to zero across the household but one side can sit in the
 * period alone, so they stay out unless the list is the transfer category.
 */
export function budgetInboxSignedTotal(
  rows: readonly Pick<BudgetTransactionRow, "amount" | "category" | "flow">[],
  options: { includeTransfers: boolean },
): { total: number; excludedTransferCount: number } {
  let total = 0;
  let excludedTransferCount = 0;
  for (const row of rows) {
    if (
      !options.includeTransfers &&
      isBudgetAccountTransferCategory(row.category)
    ) {
      excludedTransferCount += 1;
      continue;
    }
    total +=
      row.flow === "expense" ? -Math.abs(row.amount) : Math.abs(row.amount);
  }
  return { total, excludedTransferCount };
}

/** Listed Kontotransfer rows — same visibility as the inbox. */
export function countBudgetInboxAccountTransfers(
  rows: readonly Pick<
    BudgetTransactionRow,
    "category" | "cleared" | "importHash" | "splitRole"
  >[],
): number {
  let count = 0;
  for (const row of rows) {
    if (budgetTransactionIsInboxHidden(row)) continue;
    if (!isBudgetAccountTransferCategory(row.category)) continue;
    count += 1;
  }
  return count;
}

/** Insert or replace a saved line; drop it when it left the viewed period/category. */
export function mergeBudgetInboxRow(
  prev: BudgetTransactionRow[],
  saved: BudgetTransactionRow,
  options: {
    year: number;
    month: BudgetSpendMonth;
    enforceCategory?: string | null;
    enforceAccountId?: string | null;
  },
): BudgetTransactionRow[] {
  const yearAll = isBudgetSpendMonthAll(options.month);
  const period = periodFromBudgetTransactionDate(saved.date);
  if (period) {
    const outOfYear = period.year !== options.year;
    const outOfMonth =
      !yearAll &&
      typeof options.month === "number" &&
      period.month !== options.month;
    if (outOfYear || outOfMonth) {
      return prev.filter((row) => row.id !== saved.id);
    }
  }
  if (options.enforceCategory && saved.category !== options.enforceCategory) {
    return prev.filter((row) => row.id !== saved.id);
  }
  if (
    options.enforceAccountId &&
    saved.accountId !== options.enforceAccountId
  ) {
    return prev.filter((row) => row.id !== saved.id);
  }
  if (budgetTransactionIsInboxHidden(saved)) {
    return prev.filter((row) => row.id !== saved.id);
  }
  const idx = prev.findIndex((row) => row.id === saved.id);
  if (idx === -1) {
    return [...prev, saved];
  }
  const next = [...prev];
  next[idx] = saved;
  return next;
}

/** After split, list the legs; after unsplit, drop sibling legs and show identity. */
export function mergeBudgetInboxSplitGroup(
  prev: BudgetTransactionRow[],
  input: {
    identity: BudgetTransactionRow;
    legs: readonly BudgetTransactionRow[];
  },
  options: {
    year: number;
    month: BudgetSpendMonth;
    enforceCategory?: string | null;
    enforceAccountId?: string | null;
  },
): BudgetTransactionRow[] {
  const parentId = input.identity.id;
  const withoutGroup = prev.filter(
    (row) => row.id !== parentId && row.splitParentId !== parentId,
  );
  if (input.legs.length >= 2) {
    return input.legs.reduce(
      (acc, leg) => mergeBudgetInboxRow(acc, leg, options),
      withoutGroup,
    );
  }
  return mergeBudgetInboxRow(withoutGroup, input.identity, options);
}

function shouldKeepBudgetInboxLocalRow(
  local: BudgetTransactionRow,
  seed: BudgetTransactionRow,
): boolean {
  // Envelope fail-soft hides payee as "". Don't let a just-saved title vanish.
  if (!seed.payee.trim() && local.payee.trim()) return true;
  // Same write or a stale GET in the same React batch: keep the captain's payee.
  if (local.payee !== seed.payee && local.updatedAt >= seed.updatedAt) {
    return true;
  }
  return local.updatedAt > seed.updatedAt;
}

/**
 * Apply a server seed without clobbering a just-saved line.
 * Refresh / RSC can lag the PATCH; overlay keeps the captain's write.
 * `overlay` wins over `local` when merge and seed land in the same React batch.
 */
export function applyBudgetInboxRowSeed(
  seed: readonly BudgetTransactionRow[],
  local: readonly BudgetTransactionRow[],
  overlay: readonly BudgetTransactionRow[] = [],
): BudgetTransactionRow[] {
  const localById = new Map(local.map((row) => [row.id, row]));
  for (const row of overlay) {
    localById.set(row.id, row);
  }
  const seeded = seed.map((row) => {
    const prev = localById.get(row.id);
    if (prev && shouldKeepBudgetInboxLocalRow(prev, row)) return prev;
    return row;
  });
  const seedIds = new Set(seed.map((row) => row.id));
  const extra = [...localById.values()].filter(
    (row) =>
      !seedIds.has(row.id) &&
      (isBudgetTransactionTempId(row.id) ||
        overlay.some((saved) => saved.id === row.id)),
  );
  return extra.length > 0 ? [...seeded, ...extra] : seeded;
}

/** Year-All `?category=` inbox page cached on the client. */
export type BudgetInboxScopedList = {
  category: string;
  year: number;
  rows: BudgetTransactionRow[];
  hasMore: boolean;
  nextCursor: string | null;
};

export function budgetInboxScopedCacheKey(
  year: number,
  category: string,
): string {
  return `${year}::${category}`;
}

export type BudgetInboxRowMergeScope = {
  year: number;
  month: BudgetSpendMonth;
  enforceAccountId?: string | null;
};

/**
 * Seed + local, then fold just-saved rows through `mergeBudgetInboxRow`
 * so a recategorize cannot land in (or stay on) the wrong Year-All list.
 */
export function applyBudgetInboxScopedSeed(
  seed: readonly BudgetTransactionRow[],
  local: readonly BudgetTransactionRow[],
  overlay: readonly BudgetTransactionRow[],
  options: BudgetInboxRowMergeScope & { enforceCategory: string },
): BudgetTransactionRow[] {
  const combined = applyBudgetInboxRowSeed(seed, local, []);
  return overlay.reduce(
    (rows, saved) => mergeBudgetInboxRow(rows, saved, options),
    combined,
  );
}

/** Drop or insert a split group in every cached Year-All category list. */
export function mergeSavedSplitGroupIntoScopedCache(
  cache: ReadonlyMap<string, BudgetInboxScopedList>,
  identity: BudgetTransactionRow,
  legs: readonly BudgetTransactionRow[],
  options: BudgetInboxRowMergeScope,
): Map<string, BudgetInboxScopedList> {
  const next = new Map(cache);
  for (const [key, list] of next) {
    if (list.year !== options.year) continue;
    next.set(key, {
      ...list,
      rows: mergeBudgetInboxSplitGroup(
        list.rows,
        { identity, legs },
        {
          year: options.year,
          month: options.month,
          enforceCategory: list.category,
          enforceAccountId: options.enforceAccountId,
        },
      ),
    });
  }
  return next;
}

/** Drop or insert a saved booking in every cached Year-All category list. */
export function mergeSavedRowIntoScopedCache(
  cache: ReadonlyMap<string, BudgetInboxScopedList>,
  saved: BudgetTransactionRow,
  options: BudgetInboxRowMergeScope,
): Map<string, BudgetInboxScopedList> {
  const next = new Map(cache);
  for (const [key, list] of next) {
    if (list.year !== options.year) continue;
    next.set(key, {
      ...list,
      rows: mergeBudgetInboxRow(list.rows, saved, {
        year: options.year,
        month: options.month,
        enforceCategory: list.category,
        enforceAccountId: options.enforceAccountId,
      }),
    });
  }
  return next;
}

export function removeIdFromScopedCache(
  cache: ReadonlyMap<string, BudgetInboxScopedList>,
  id: string,
): Map<string, BudgetInboxScopedList> {
  const next = new Map(cache);
  for (const [key, list] of next) {
    const rows = list.rows.filter((row) => row.id !== id);
    if (rows.length === list.rows.length) continue;
    next.set(key, { ...list, rows });
  }
  return next;
}

export function seedScopedCacheIfAbsent(
  cache: Map<string, BudgetInboxScopedList>,
  seed: BudgetInboxScopedList,
): Map<string, BudgetInboxScopedList> {
  const key = budgetInboxScopedCacheKey(seed.year, seed.category);
  if (cache.has(key)) return cache;
  const next = new Map(cache);
  next.set(key, seed);
  return next;
}

export function filterBudgetInboxByCategory(
  rows: readonly BudgetTransactionRow[],
  category: string | null | undefined,
): BudgetTransactionRow[] {
  const wanted = category?.trim() ?? "";
  if (!wanted) return rows as BudgetTransactionRow[];
  if (isBudgetAccountTransferCategory(wanted)) {
    return rows.filter((row) => isBudgetAccountTransferCategory(row.category));
  }
  if (isUncategorizedBudgetCategory(wanted)) {
    return rows.filter((row) => isUncategorizedBudgetCategory(row.category));
  }
  return rows.filter((row) => row.category === wanted);
}

export type BudgetInboxScopedResolve = {
  list: BudgetInboxScopedList | null;
  loading: boolean;
};

/**
 * Live cache wins. SSR seed is only for the first paint of a category
 * that has not been written this session.
 */
export function resolveBudgetInboxScopedList(options: {
  cache: ReadonlyMap<string, BudgetInboxScopedList>;
  year: number;
  category: string | null;
  ssrSeed: BudgetCategoryScopedTransactions | null;
  allowSsrSeed: boolean;
}): BudgetInboxScopedResolve {
  if (!options.category) {
    return { list: null, loading: false };
  }
  const cached = options.cache.get(
    budgetInboxScopedCacheKey(options.year, options.category),
  );
  if (cached) return { list: cached, loading: false };
  if (
    options.allowSsrSeed &&
    budgetInboxCategoryScopedMatchesSeed(options.ssrSeed, options.category)
  ) {
    return {
      list: {
        category: options.ssrSeed.category,
        year: options.year,
        rows: options.ssrSeed.rows,
        hasMore: options.ssrSeed.hasMore,
        nextCursor: options.ssrSeed.nextCursor,
      },
      loading: false,
    };
  }
  return { list: null, loading: true };
}

export type BudgetInboxDayGroup<T> = {
  /** YYYY-MM-DD, or "" for rows without a readable date. */
  date: string;
  rows: T[];
  /** Signed day total. Own-account transfers stay out unless asked for. */
  total: number;
};

/**
 * Consecutive rows of one day, in list order. The list is already sorted by
 * date, so this never reorders: a day that appears twice stays two groups.
 */
export function groupBudgetInboxRowsByDay<
  T extends Pick<BudgetTransactionRow, "date" | "amount" | "category" | "flow">,
>(
  rows: readonly T[],
  options: { includeTransfers: boolean },
): BudgetInboxDayGroup<T>[] {
  const groups: BudgetInboxDayGroup<T>[] = [];
  for (const row of rows) {
    const date = /^\d{4}-\d{2}-\d{2}/.exec(row.date.trim())?.[0] ?? "";
    const last = groups.at(-1);
    if (last && last.date === date) {
      last.rows.push(row);
    } else {
      groups.push({ date, rows: [row], total: 0 });
    }
  }
  for (const group of groups) {
    group.total = budgetInboxSignedTotal(group.rows, options).total;
  }
  return groups;
}

/** "Mon, 7 Dec" in the captain's locale. Empty for an unreadable date. */
export function formatBudgetInboxDayHeading(
  isoDate: string,
  locale: string,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return "";
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

export type BudgetInboxSortColumn =
  | "date"
  | "payee"
  | "category"
  | "importNote"
  | "amount";

/** Bookings in the order the table header asks for. Never sorts in place. */
export function sortBudgetInboxRows(
  rows: readonly BudgetTransactionRow[],
  options: {
    column: BudgetInboxSortColumn;
    desc: boolean;
    locale: string;
    categoryLabel: (category: string) => string;
    payeeLabel: (row: BudgetTransactionRow) => string;
    accountLabel: (row: BudgetTransactionRow) => string;
  },
): BudgetTransactionRow[] {
  const { column, desc, locale } = options;
  const byText = (
    a: BudgetTransactionRow,
    b: BudgetTransactionRow,
    label: (row: BudgetTransactionRow) => string,
  ) => label(a).localeCompare(label(b), locale);
  const compare = (a: BudgetTransactionRow, b: BudgetTransactionRow) => {
    switch (column) {
      case "date":
        return (
          a.date.localeCompare(b.date) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id)
        );
      case "payee":
        return byText(a, b, options.payeeLabel);
      case "category":
        return byText(a, b, (row) => options.categoryLabel(row.category));
      case "importNote":
        return byText(a, b, options.accountLabel);
      case "amount":
        return a.amount - b.amount;
    }
  };
  return [...rows].sort((a, b) => (desc ? -compare(a, b) : compare(a, b)));
}

/** Listed bookings that still need a category: the "To review" list. */
export function countBudgetInboxToReview(
  rows: readonly BudgetTransactionRow[],
  accountId: string | null = null,
): number {
  return rows.filter(
    (row) =>
      isUncategorizedBudgetCategory(row.category) &&
      !budgetTransactionIsInboxHidden(row) &&
      (!accountId || row.accountId === accountId),
  ).length;
}

/**
 * Bookings of the "No category" list: the open ones, plus those that just got
 * a category here. They keep their place until the list is opened again.
 */
export function budgetInboxReviewRows(
  rows: readonly BudgetTransactionRow[],
  kept: ReadonlyMap<string, BudgetTransactionRow>,
): BudgetTransactionRow[] {
  const listed = rows.filter(
    (row) => isUncategorizedBudgetCategory(row.category) || kept.has(row.id),
  );
  // A year's list holds open bookings only, so a saved one has left it.
  const present = new Set(listed.map((row) => row.id));
  return [
    ...listed,
    ...[...kept.values()].filter((row) => !present.has(row.id)),
  ];
}

/** Every booking the "All" list shows for the account. */
export function countBudgetInboxListed(
  rows: readonly BudgetTransactionRow[],
  accountId: string | null = null,
): number {
  return rows.filter(
    (row) =>
      !budgetTransactionIsInboxHidden(row) &&
      (!accountId || row.accountId === accountId),
  ).length;
}
