/** Client-safe helper to clear all planned amounts for a year. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export async function clearBudgetPlannedYearClient(
  year: number,
): Promise<{ cleared: number; rows?: BudgetEntryRow[] }> {
  const data = await captainFetchJson<{
    cleared?: number;
    rows?: BudgetEntryRow[];
  }>(withHouseholdPersonQuery("/api/budget/entries/clear-year"), {
    method: "POST",
    body: JSON.stringify({ year }),
  });
  return {
    cleared: data.cleared ?? 0,
    rows: data.rows,
  };
}
