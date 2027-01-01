"use client";

import { useCallback, useMemo, useState } from "react";

import {
  isUncategorizedBudgetCategory,
  UNCATEGORIZED_BUDGET_CATEGORY,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  countBudgetInboxListed,
  countBudgetInboxToReview,
} from "@/lib/captain/budget/budget-inbox-list-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

const NONE_KEPT: ReadonlyMap<string, BudgetTransactionRow> = new Map();

export type BudgetInboxReviewChoice = "review" | "all";

/**
 * "No category" is the list of bookings to sort. The bookings open on it when
 * there is something to do, and it stays open once the last one is done, so
 * the reader sees that they finished. A filter or a search always looks
 * through every booking.
 *
 * A booking that gets its category here keeps its place, ticked, until the
 * list is opened again. Taking it out would move the next one under the
 * pointer.
 */
export function useBudgetInboxReview({
  rows,
  partial,
  accountId,
  filtered,
  searching,
}: {
  rows: readonly BudgetTransactionRow[];
  partial: boolean;
  accountId: string | null;
  filtered: boolean;
  searching: boolean;
}) {
  const count = useMemo(
    () => (partial ? null : countBudgetInboxToReview(rows, accountId)),
    [accountId, partial, rows],
  );
  const total = useMemo(
    () => (partial ? null : countBudgetInboxListed(rows, accountId)),
    [accountId, partial, rows],
  );
  // The page remounts per period, so the first count decides once.
  const [choice, setChoice] = useState<BudgetInboxReviewChoice>(() =>
    count ? "review" : "all",
  );
  const [kept, setKept] =
    useState<ReadonlyMap<string, BudgetTransactionRow>>(NONE_KEPT);
  const release = useCallback(() => setKept(NONE_KEPT), []);
  const choose = useCallback((next: BudgetInboxReviewChoice) => {
    setKept(NONE_KEPT);
    setChoice(next);
  }, []);
  /**
   * A booking was saved: tick it, or open it again. One that is not `listed`
   * here only changes a tick that is there already.
   */
  const note = useCallback((row: BudgetTransactionRow, listed = true) => {
    setKept((prev) => {
      if (!listed && !prev.has(row.id)) return prev;
      const next = new Map(prev);
      if (isUncategorizedBudgetCategory(row.category)) next.delete(row.id);
      else next.set(row.id, row);
      return next;
    });
  }, []);
  const forget = useCallback((ids: ReadonlySet<string>) => {
    setKept((prev) =>
      [...prev.keys()].some((id) => ids.has(id))
        ? new Map([...prev].filter(([id]) => !ids.has(id)))
        : prev,
    );
  }, []);
  const active = choice === "review" && !filtered && !searching;
  return {
    count,
    total,
    /** Offered while no other filter is on. */
    offered: !filtered,
    active,
    /** The category the list keeps to while reviewing. */
    listCategory: active ? UNCATEGORIZED_BUDGET_CATEGORY : undefined,
    /** Bookings that got a category in this visit to the list. */
    kept: active ? kept : NONE_KEPT,
    note,
    forget,
    release,
    setChoice: choose,
  };
}
