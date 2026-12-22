/**
 * Split leg counts for list rows.
 * Kept out of budget-split.ts so transaction reads do not value-import
 * the wallet write path (rules ↔ transactions cycle).
 */

import "server-only";

import { and, inArray } from "drizzle-orm";
import {
  budgetTransactionIsSplitIdentity,
  budgetTransactionIsSplitLeg,
} from "@/lib/captain/budget/budget-split-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import type { CaptainDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";

export async function attachBudgetSplitLegCounts(
  db: CaptainDb,
  userIds: readonly string[],
  rows: BudgetTransactionRow[],
): Promise<BudgetTransactionRow[]> {
  const parentIds = Array.from(
    new Set(
      rows.flatMap((row) => {
        if (budgetTransactionIsSplitIdentity(row)) return [row.id];
        if (budgetTransactionIsSplitLeg(row) && row.splitParentId) {
          return [row.splitParentId];
        }
        return [];
      }),
    ),
  );
  if (parentIds.length === 0) return rows;
  const legs = await db
    .select({
      parentId: budgetTransactions.splitParentId,
      category: budgetTransactions.category,
    })
    .from(budgetTransactions)
    .where(
      and(
        ledgerUserIdPredicate(budgetTransactions.userId, [...userIds]),
        inArray(budgetTransactions.splitParentId, parentIds),
      ),
    );
  const byParent = new Map<string, { n: number; categories: string[] }>();
  for (const leg of legs) {
    if (!leg.parentId) continue;
    const current = byParent.get(leg.parentId) ?? { n: 0, categories: [] };
    current.n += 1;
    if (!current.categories.includes(leg.category)) {
      current.categories.push(leg.category);
    }
    byParent.set(leg.parentId, current);
  }
  return rows.map((row) => {
    const parentId = budgetTransactionIsSplitIdentity(row)
      ? row.id
      : budgetTransactionIsSplitLeg(row)
        ? row.splitParentId
        : null;
    if (!parentId) return row;
    const attached = byParent.get(parentId);
    return {
      ...row,
      splitLegCount: attached?.n ?? 0,
      splitLegCategories: attached?.categories ?? [],
    };
  });
}
