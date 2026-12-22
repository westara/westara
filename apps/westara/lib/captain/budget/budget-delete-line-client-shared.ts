/** Client-safe helper to remove a full forecast plan line for a year. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type DeleteBudgetPlannedLineInput = {
  year: number;
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
};

export async function deleteBudgetPlannedLineClient(
  input: DeleteBudgetPlannedLineInput,
): Promise<number> {
  const data = await captainFetchJson<{ deleted?: number }>(
    withHouseholdPersonQuery("/api/budget/entries/delete-line"),
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return data.deleted ?? 0;
}
