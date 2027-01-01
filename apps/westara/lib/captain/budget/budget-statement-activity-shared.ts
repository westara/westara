/**
 * Einrichten "Buchungen holen" ticks on the first booking of the captain's
 * own: imported, synced, or entered by hand. Rows the app wrote itself carry
 * one of these prefixes in `importHash` and never tick it.
 */
export const NON_REAL_BUDGET_IMPORT_PREFIXES = [
  "demo:",
  "legacy-bucket:",
  "reconcile:drop:",
  "starter:",
] as const;
