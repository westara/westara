/**
 * localStorage recents for the category combobox.
 * Pure parse/push lives in budget-category-picker-shared.ts.
 */

import {
  BUDGET_CATEGORY_RECENTS_KEY,
  type BudgetCategoryRecentEntry,
  parseBudgetCategoryRecents,
} from "@/lib/captain/budget/budget-category-picker-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

const EMPTY_CATEGORY_RECENTS: BudgetCategoryRecentEntry[] = [];

/** This tab wins over a stale storage read until another tab writes. */
let sessionCategoryRecents: BudgetCategoryRecentEntry[] | null = null;

export const categoryRecentsCache = createKeyedObjectSnapshotCache<
  BudgetCategoryRecentEntry[]
>(
  () => {
    if (sessionCategoryRecents) return sessionCategoryRecents;
    try {
      if (typeof window === "undefined") return EMPTY_CATEGORY_RECENTS;
      return parseBudgetCategoryRecents(
        window.localStorage.getItem(BUDGET_CATEGORY_RECENTS_KEY),
      );
    } catch {
      return EMPTY_CATEGORY_RECENTS;
    }
  },
  (rows) => rows.map((row) => `${row.flow}:${row.value}`).join("\0"),
  EMPTY_CATEGORY_RECENTS,
);

const listeners = new Set<() => void>();

export function subscribeBudgetCategoryRecents(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === BUDGET_CATEGORY_RECENTS_KEY || event.key === null) {
      sessionCategoryRecents = null;
      onStoreChange();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(onStoreChange);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function writeBudgetCategoryRecents(rows: BudgetCategoryRecentEntry[]) {
  const next = categoryRecentsCache.remember(rows);
  sessionCategoryRecents = next;
  try {
    window.localStorage.setItem(
      BUDGET_CATEGORY_RECENTS_KEY,
      JSON.stringify(next),
    );
  } catch {
    // Private mode: the session copy still drives this tab.
  }
  for (const listener of listeners) listener();
}

export function resetBudgetCategoryRecentsForTests() {
  sessionCategoryRecents = null;
  categoryRecentsCache.resetForTests();
}
