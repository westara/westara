import "server-only";

import { and, eq } from "drizzle-orm";

import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { isBudgetTransactionRollupEntry } from "@/lib/captain/budget/budget-rollup-shared";
import { budgetEntries } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

/** Zero planned amounts for a year. Actuals and other years stay. */
export async function clearBudgetPlannedYear(
  actorUserId: string,
  year: number,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<number> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);

  const affected = await withHouseholdLedgerWrite(scope, async (db) => {
    const candidates = await db
      .select({
        id: budgetEntries.id,
        entryKind: budgetEntries.entryKind,
        recurrence: budgetEntries.recurrence,
        notes: budgetEntries.notes,
        planned: budgetEntries.planned,
        actual: budgetEntries.actual,
      })
      .from(budgetEntries)
      .where(
        and(eq(budgetEntries.userId, userId), eq(budgetEntries.year, year)),
      );

    let count = 0;
    for (const cand of candidates) {
      const planned = Number(cand.planned);
      if (!Number.isFinite(planned) || planned === 0) continue;

      const actual = Number(cand.actual);
      const keepRow =
        isBudgetTransactionRollupEntry(cand) ||
        (Number.isFinite(actual) && actual > 0);

      if (keepRow) {
        await db
          .update(budgetEntries)
          .set({ planned: "0", updatedAt: new Date() })
          .where(
            and(
              eq(budgetEntries.id, cand.id),
              eq(budgetEntries.userId, userId),
            ),
          );
        count += 1;
        continue;
      }

      const del = await db
        .delete(budgetEntries)
        .where(
          and(eq(budgetEntries.id, cand.id), eq(budgetEntries.userId, userId)),
        )
        .returning({ id: budgetEntries.id });
      count += del.length;
    }
    return count;
  });

  if (affected > 0) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_entry.clear_year",
      entityType: "budget_entry",
      metadata: {
        year,
        affected,
        dataUserId: userId,
      },
    });
  }
  return affected;
}
