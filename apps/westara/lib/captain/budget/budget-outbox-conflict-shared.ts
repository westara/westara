/** Client-safe outbox sync conflict helpers. */

import type { BudgetOutboxEntry } from "@/lib/captain/budget/budget-outbox-shared";

export type BudgetOutboxConflict = {
  entryId: number;
  operation: BudgetOutboxEntry["operation"];
  message: string;
  localPayee?: string;
  localAmount?: number;
  localCategory?: string;
  localFlow?: string;
  serverPayee?: string;
  serverAmount?: number;
  serverCategory?: string;
  serverFlow?: string;
};

/**
 * Automatic flush stops at an unresolved conflict so a later online/remount
 * flush cannot replay the contested write. A keep-mine retry passes that id.
 */
export function budgetOutboxFlushShouldStop(
  entryId: number | undefined,
  conflictEntryIds: ReadonlySet<number>,
  retryEntryId?: number,
): boolean {
  if (entryId == null) return false;
  if (!conflictEntryIds.has(entryId)) return false;
  return entryId !== retryEntryId;
}

export function extractLocalConflictFields(
  operation: BudgetOutboxEntry["operation"],
): Pick<
  BudgetOutboxConflict,
  "localPayee" | "localAmount" | "localCategory" | "localFlow"
> {
  if (operation.kind === "create") {
    const payload = operation.payload as {
      payee?: string;
      amount?: number;
      category?: string;
      flow?: string;
    };
    return {
      localPayee: payload.payee?.trim(),
      localAmount:
        typeof payload.amount === "number" ? payload.amount : undefined,
      localCategory: payload.category,
      localFlow: payload.flow,
    };
  }
  if (operation.kind === "patch") {
    const payload = operation.payload as {
      payee?: string;
      amount?: number;
      category?: string;
      flow?: string;
    };
    return {
      localPayee: payload.payee?.trim(),
      localAmount:
        typeof payload.amount === "number" ? payload.amount : undefined,
      localCategory: payload.category,
      localFlow: payload.flow,
    };
  }
  return {};
}

export const BUDGET_OUTBOX_CONFLICTS_STORAGE_KEY =
  "captain.budget.outbox.conflicts";

export function readBudgetOutboxConflicts(): BudgetOutboxConflict[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(
      BUDGET_OUTBOX_CONFLICTS_STORAGE_KEY,
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BudgetOutboxConflict[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeBudgetOutboxConflicts(
  conflicts: BudgetOutboxConflict[],
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      BUDGET_OUTBOX_CONFLICTS_STORAGE_KEY,
      JSON.stringify(conflicts),
    );
  } catch {
    // ignore
  }
}

export function clearBudgetOutboxConflicts(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(BUDGET_OUTBOX_CONFLICTS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export const SOVEREIGN_OFFLINE_EXPLAINER_DISMISSED_KEY =
  "captain.sovereign.offline.explainer.dismissed";

export function isSovereignOfflineExplainerDismissed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return (
      window.localStorage.getItem(SOVEREIGN_OFFLINE_EXPLAINER_DISMISSED_KEY) ===
      "1"
    );
  } catch {
    return true;
  }
}

export function dismissSovereignOfflineExplainer(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOVEREIGN_OFFLINE_EXPLAINER_DISMISSED_KEY, "1");
  } catch {
    // ignore
  }
}
