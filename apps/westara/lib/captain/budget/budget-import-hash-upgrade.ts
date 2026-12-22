import "server-only";

import { and, eq, ne } from "drizzle-orm";

import type { CaptainDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";

/**
 * Rewrite one stored row's import hash to its current form (an old plain
 * `ref:` row matched by a `ref:servicer:` line). The unique index is
 * (user, import_hash): when the new form is already taken, keep the old
 * hash and return false — no error, the line still counts as stored.
 */
export async function upgradeStoredBankCsvImportHash(
  db: CaptainDb,
  userId: string,
  rowId: string,
  toHash: string,
): Promise<boolean> {
  const [taken] = await db
    .select({ id: budgetTransactions.id })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        eq(budgetTransactions.importHash, toHash),
        ne(budgetTransactions.id, rowId),
      ),
    )
    .limit(1);
  if (taken) return false;
  await db
    .update(budgetTransactions)
    .set({ importHash: toHash, updatedAt: new Date() })
    .where(
      and(
        eq(budgetTransactions.id, rowId),
        eq(budgetTransactions.userId, userId),
      ),
    );
  return true;
}
