/** Pure helpers to coalesce offline budget transaction outbox ops. */

import type {
  BudgetTransactionCreateInput,
  BudgetTransactionPatchInput,
} from "@/lib/captain/budget/budget-transactions-shared";

/** Fold a patch into a pending create payload (offline edit before first sync). */
export function mergeCreateInputWithPatch(
  create: BudgetTransactionCreateInput,
  patch: BudgetTransactionPatchInput,
): BudgetTransactionCreateInput {
  return {
    ...create,
    ...(patch.date != null ? { date: patch.date } : {}),
    ...(patch.payee != null ? { payee: patch.payee } : {}),
    ...(patch.amount != null ? { amount: patch.amount } : {}),
    ...(patch.flow != null ? { flow: patch.flow } : {}),
    ...(patch.category != null ? { category: patch.category } : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
    ...(patch.importNote !== undefined ? { importNote: patch.importNote } : {}),
    ...(patch.accountId !== undefined ? { accountId: patch.accountId } : {}),
  };
}

/** Merge two patches so later fields win (offline double-edit before sync). */
export function mergePatchInputs(
  earlier: BudgetTransactionPatchInput,
  later: BudgetTransactionPatchInput,
): BudgetTransactionPatchInput {
  return {
    ...earlier,
    ...later,
    // Explicit null notes/importNote/accountId must survive later undefined skips
    notes:
      later.notes !== undefined
        ? later.notes
        : earlier.notes !== undefined
          ? earlier.notes
          : undefined,
    importNote:
      later.importNote !== undefined
        ? later.importNote
        : earlier.importNote !== undefined
          ? earlier.importNote
          : undefined,
    accountId:
      later.accountId !== undefined
        ? later.accountId
        : earlier.accountId !== undefined
          ? earlier.accountId
          : undefined,
  };
}

/** Permanent client/server errors that should not infinite-retry on flush. */
export function isPermanentBudgetTransactionStatus(status: number): boolean {
  return (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    status === 404 ||
    status === 409 ||
    status === 422
  );
}
