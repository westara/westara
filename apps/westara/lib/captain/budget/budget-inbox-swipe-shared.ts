/** Mobile Actuals inbox swipe policy. Pure; no DOM. */

import { isBudgetTransactionTempId } from "@/lib/captain/budget/budget-transactions-shared";

export type BudgetInboxSwipeLeft = "mark-contract" | "open-contract";

/**
 * Left-swipe on a booking is never delete (that stays on the edit sheet).
 * Gate off or a queued temp row → no left rail.
 */
export function resolveBudgetInboxSwipeLeft(input: {
  contractsEnabled: boolean;
  transactionId: string;
  contractId?: string | null;
}): BudgetInboxSwipeLeft | null {
  if (!input.contractsEnabled) return null;
  if (isBudgetTransactionTempId(input.transactionId)) return null;
  if (input.contractId?.trim()) return "open-contract";
  return "mark-contract";
}
