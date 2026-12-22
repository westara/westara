/** Client-safe helpers: spending/income lines must link to a Captain account. */

/** True when a budget actual/income line is linked to a Captain account. */
export function hasBudgetTransactionAccountId(
  accountId: string | null | undefined,
): accountId is string {
  return Boolean(accountId?.trim());
}

/**
 * Create still needs a cash account. Edit (category, payee, …) must not
 * block when the line has no account — common after AIS extras were deleted.
 */
export function canSubmitBudgetTransactionAccount(input: {
  accountsLoaded: boolean;
  accountId: string | null | undefined;
  mode?: "create" | "edit";
}): boolean {
  if (!input.accountsLoaded) return false;
  if (input.mode === "edit") return true;
  return hasBudgetTransactionAccountId(input.accountId);
}

/** Prefer the picker, then the stored line. Create may use a sole-cash fallback. */
export function resolveBudgetTransactionAccountForSave(input: {
  mode: "create" | "edit";
  selectedId?: string | null;
  existingId?: string | null;
  fallbackId?: string | null;
}): { accountId: string | null; missingRequired: boolean } {
  const selected = input.selectedId?.trim() || null;
  const existing = input.existingId?.trim() || null;
  const fallback = input.fallbackId?.trim() || null;
  const accountId =
    input.mode === "edit"
      ? (selected ?? existing)
      : (selected ?? existing ?? fallback);
  return {
    accountId,
    missingRequired: input.mode === "create" && !accountId,
  };
}
