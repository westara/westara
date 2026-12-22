import "server-only";

import { and, inArray } from "drizzle-orm";

import {
  type ClearedTwinPartner,
  type ClearedTwinRow,
  clearedTwinPairIds,
  indexClearedTwinPartners,
} from "@/lib/captain/budget/budget-actuals-cleared-twin-shared";
import type { CaptainDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";

/**
 * Reconcile partners (by `transfer_pair_id`) of the hidden twins in `rows`,
 * wherever they sit in time. Preview (import-impact read) and persist both
 * judge a hidden twin from this, so they give the same answer.
 */
export async function loadClearedTwinPartners(
  db: CaptainDb,
  userIds: readonly string[],
  rows: readonly ClearedTwinRow[],
): Promise<Map<string, ClearedTwinPartner[]>> {
  const pairIds = clearedTwinPairIds(rows);
  if (pairIds.length === 0 || userIds.length === 0) return new Map();
  const partners = await db
    .select({
      accountId: budgetTransactions.accountId,
      cleared: budgetTransactions.cleared,
      transferPairId: budgetTransactions.transferPairId,
    })
    .from(budgetTransactions)
    .where(
      and(
        ledgerUserIdPredicate(budgetTransactions.userId, userIds),
        inArray(budgetTransactions.transferPairId, pairIds),
      ),
    );
  return indexClearedTwinPartners(partners);
}
