/** Client helpers to reverse Autopilot apply mutations. */

import { syncWithdrawalDepositClient } from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import type { BudgetRuleApplyChange } from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import { patchBudgetTransactionClient } from "@/lib/captain/budget/budget-transactions-client-shared";

/**
 * One booking after the other, for a safe rollup. A withdrawal that put cash
 * in the Portemonnaie takes its deposit along. When the cash is spent already
 * the deposit has to stay: the other bookings still change, then it fails.
 */
async function writeChanges(
  changes: readonly BudgetRuleApplyChange[],
  patchFor: (
    change: BudgetRuleApplyChange,
  ) => Parameters<typeof patchBudgetTransactionClient>[1],
): Promise<void> {
  let failed: { error: unknown } | null = null;
  for (const change of changes) {
    await patchBudgetTransactionClient(change.transactionId, patchFor(change));
    if (!change.cashDeposit) continue;
    try {
      await syncWithdrawalDepositClient(change.transactionId);
    } catch (error) {
      failed ??= { error };
    }
  }
  if (failed) throw failed.error;
}

/** Restore categories/flows from an apply snapshot. */
export async function restoreBudgetRuleApplyChanges(
  changes: readonly BudgetRuleApplyChange[],
): Promise<void> {
  await writeChanges(changes, (change) => ({
    category: change.fromCategory,
    flow: change.fromFlow,
    ...(change.fromPayee != null ? { payee: change.fromPayee } : {}),
  }));
}

/** Re-apply categories/flows from an apply snapshot. */
export async function reapplyBudgetRuleApplyChanges(
  changes: readonly BudgetRuleApplyChange[],
): Promise<void> {
  await writeChanges(changes, (change) => ({
    category: change.toCategory,
    flow: change.toFlow,
    ...(change.toPayee != null ? { payee: change.toPayee } : {}),
  }));
}
