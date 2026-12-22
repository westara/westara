/** Client helpers to reverse Autopilot apply mutations. */

import { cashWithdrawalLogbookExternalRef } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import type { BudgetRuleApplyChange } from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import { patchBudgetTransactionClient } from "@/lib/captain/budget/budget-transactions-client-shared";
import {
  createLogbookTransactionClient,
  deleteLogbookTransactionClient,
} from "@/lib/captain/logbook/logbook-api-client";

/** Restore categories/flows from an apply snapshot (sequential for rollup safety). */
export async function restoreBudgetRuleApplyChanges(
  changes: readonly BudgetRuleApplyChange[],
): Promise<void> {
  for (const change of changes) {
    await patchBudgetTransactionClient(change.transactionId, {
      category: change.fromCategory,
      flow: change.fromFlow,
      ...(change.fromPayee != null ? { payee: change.fromPayee } : {}),
    });
    const depositId = change.cashDeposit?.logbookTransactionId;
    if (!depositId) continue;
    try {
      await deleteLogbookTransactionClient(depositId);
    } catch {
      // Already removed. The category restore still stands.
    }
  }
}

/** Re-apply categories/flows from an apply snapshot. */
export async function reapplyBudgetRuleApplyChanges(
  changes: readonly BudgetRuleApplyChange[],
): Promise<void> {
  for (const change of changes) {
    await patchBudgetTransactionClient(change.transactionId, {
      category: change.toCategory,
      flow: change.toFlow,
      ...(change.toPayee != null ? { payee: change.toPayee } : {}),
    });
    const deposit = change.cashDeposit;
    if (!deposit) continue;
    await createLogbookTransactionClient({
      accountId: deposit.accountId,
      symbol: "EUR",
      name: deposit.name,
      transactionType: "transfer_in",
      transactionDate: deposit.date,
      quantity: deposit.amount,
      amountEur: deposit.amount,
      currency: "EUR",
      externalRef: cashWithdrawalLogbookExternalRef(change.transactionId),
      confirmDuplicate: true,
    });
  }
}
