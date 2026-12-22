/** Client-safe helper for reclassifying (changing Rechnungstyp + Rhythmus) a whole forecast line. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { BudgetApplyScope } from "@/lib/captain/budget/budget-apply-scope-shared";
import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type BudgetReclassifyLineInput = {
  year: number;
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind; // old
  recurrence: BudgetRecurrence | null;
  newKind: BudgetEntryKind;
  newRecurrence: BudgetRecurrence | null;
  scope: BudgetApplyScope;
  month?: number;
};

export async function reclassifyBudgetLineClient(
  input: BudgetReclassifyLineInput,
): Promise<{ moved: number; deleted: number; entries?: BudgetEntryRow[] }> {
  const data = await captainFetchJson<{
    moved?: number;
    deleted?: number;
    entries?: BudgetEntryRow[];
  }>(withHouseholdPersonQuery("/api/budget/entries/reclassify"), {
    method: "POST",
    body: JSON.stringify(input),
  });
  return {
    moved: data.moved ?? 0,
    deleted: data.deleted ?? 0,
    entries: data.entries,
  };
}
