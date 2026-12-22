/** Client-safe: apply a draft-from-actuals plan to budget_entries.planned. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type BudgetDraftFromActualsPersistResult,
  type BudgetDraftFromActualsPlan,
  formatBudgetDraftFromActualsSummary,
} from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export async function persistBudgetDraftFromActuals(
  plan: BudgetDraftFromActualsPlan,
): Promise<BudgetDraftFromActualsPersistResult & { rows?: BudgetEntryRow[] }> {
  const summary = formatBudgetDraftFromActualsSummary(plan);
  if (plan.lines.length === 0) {
    return {
      created: 0,
      updated: 0,
      skipped: 0,
      summary,
    };
  }

  const data = await captainFetchJson<{
    ok?: boolean;
    created?: number;
    updated?: number;
    skipped?: number;
    summary?: string;
    rows?: BudgetEntryRow[];
  }>(withHouseholdPersonQuery("/api/budget/entries/draft-from-actuals"), {
    method: "POST",
    body: JSON.stringify({
      lines: plan.lines.map((line) => ({
        entryId: line.entryId,
        year: line.year,
        month: line.month,
        category: line.category,
        flow: line.flow,
        entryKind: line.entryKind,
        recurrence: line.recurrence,
        planned: line.planned,
        notes: line.notes,
      })),
    }),
  });

  if (!data.ok) {
    throw new Error("Draft apply failed");
  }

  return {
    created: data.created ?? 0,
    updated: data.updated ?? 0,
    skipped: data.skipped ?? 0,
    summary: data.summary ?? summary,
    rows: data.rows,
  };
}
