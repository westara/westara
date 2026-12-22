/** Client-safe fetch helper for budget entry rows. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export async function fetchBudgetEntriesClient(): Promise<BudgetEntryRow[]> {
  const res = await fetch(withHouseholdPersonQuery("/api/budget/entries"), {
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as {
    rows?: BudgetEntryRow[];
  } | null;
  if (!res.ok || !data?.rows) {
    throw new Error("Could not load budget entries.");
  }
  return data.rows;
}

export async function patchBudgetEntryClient(
  id: string,
  patch: { planned: number },
  person?: string | null,
): Promise<BudgetEntryRow> {
  const data = await captainFetchJson<{ entry?: BudgetEntryRow }>(
    withHouseholdPersonQuery(`/api/budget/entries/${id}`, person),
    { method: "PATCH", body: JSON.stringify(patch) },
  );
  if (!data?.entry) {
    throw new Error("Could not update budget entry.");
  }
  return data.entry;
}
