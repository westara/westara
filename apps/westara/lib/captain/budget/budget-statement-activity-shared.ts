/**
 * Einrichten “Kontoauszüge importieren” counts a budget booking only when it
 * came from a file import or a bank sync. Manual lines, demo seed, starter
 * rows, legacy month buckets, and reconcile drops do not count. A planned
 * budget is not a transaction.
 */

/** Prefixes that must never tick the statement step. */
export const NON_REAL_BUDGET_IMPORT_PREFIXES = [
  "demo:",
  "legacy-bucket:",
  "reconcile:drop:",
  "starter:",
] as const;

export function isRealImportedOrSyncedBudgetImportHash(
  importHash: string | null | undefined,
): boolean {
  const hash = importHash?.trim() ?? "";
  if (!hash) return false;
  const normalized = hash.toLowerCase();
  return !NON_REAL_BUDGET_IMPORT_PREFIXES.some((prefix) =>
    normalized.startsWith(prefix),
  );
}
