/** One-time preview of the D2 match-order change. No database. */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetRuleRow,
  compareBudgetRulesByRecency,
  compareBudgetRulesBySpecificity,
  findMatchingBudgetRuleInOrder,
  prepareBudgetRuleMatchInput,
} from "@/lib/captain/budget/budget-rules-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type MatchOrderBooking = {
  payee: string;
  bankPayee?: string | null;
  amount: number;
  flow: BudgetFlow;
  category: string;
  splitRole?: "identity" | "leg" | null;
};

const DISMISS_PREFIX = "westara.rules.matchOrderPreview.v1:";

export function budgetRulesAssistantOwnerId(
  actorUserId: string,
  filter: HouseholdPersonFilter,
): string {
  if (filter.kind === "person") return filter.userId;
  return actorUserId;
}

export function matchOrderPreviewStorageKey(ownerId: string): string {
  return `${DISMISS_PREFIX}${ownerId}`;
}

export function matchOrderPreviewDismissed(
  storage: Pick<Storage, "getItem">,
  ownerId: string,
): boolean {
  return storage.getItem(matchOrderPreviewStorageKey(ownerId)) === "1";
}

const dismissListeners = new Set<() => void>();

export function subscribeMatchOrderPreview(
  onStoreChange: () => void,
): () => void {
  dismissListeners.add(onStoreChange);
  return () => {
    dismissListeners.delete(onStoreChange);
  };
}

export function dismissMatchOrderPreview(
  storage: Pick<Storage, "setItem">,
  ownerId: string,
): void {
  storage.setItem(matchOrderPreviewStorageKey(ownerId), "1");
  for (const listener of dismissListeners) listener();
}

function writtenCategory(
  ordered: readonly BudgetRuleRow[],
  row: MatchOrderBooking,
  subject: ReturnType<typeof prepareBudgetRuleMatchInput>,
): { category: string; flow: BudgetFlow } {
  const rule = findMatchingBudgetRuleInOrder(ordered, subject);
  if (rule) return { category: rule.category, flow: rule.flow };
  return { category: row.category, flow: row.flow };
}

/**
 * Rows whose new order would write a different category or flow than the old
 * order, and that new result also differs from what is stored.
 * An unmatched side keeps the stored category and flow.
 */
export function countMatchOrderChanges(
  rules: readonly BudgetRuleRow[],
  bookings: readonly MatchOrderBooking[],
): number {
  const byRecency = [...rules].sort(compareBudgetRulesByRecency);
  const bySpecificity = [...rules].sort(compareBudgetRulesBySpecificity);
  let count = 0;
  for (const row of bookings) {
    if (row.splitRole === "identity") continue;
    const subject = prepareBudgetRuleMatchInput({
      payee: row.payee,
      bankPayee: row.bankPayee,
      amount: row.amount,
      flow: row.flow,
    });
    const previous = writtenCategory(byRecency, row, subject);
    const next = writtenCategory(bySpecificity, row, subject);
    const orderDiffers =
      previous.category !== next.category || previous.flow !== next.flow;
    const storedDiffers =
      next.category !== row.category || next.flow !== row.flow;
    if (orderDiffers && storedDiffers) count += 1;
  }
  return count;
}
