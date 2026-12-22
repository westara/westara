import "server-only";

import { and, eq, gte, like } from "drizzle-orm";

import {
  type CashSnapshotMove,
  pickCashSnapshotMove,
} from "@/lib/captain/bridge/cash-snapshot-move-shared";
import { ETORO_CASH_SNAPSHOT_NOTE_LIKE } from "@/lib/captain/etoro-connect/etoro-cash-snapshot-note-shared";
import { accounts, transactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

const LOOKBACK_MS = 48 * 60 * 60 * 1000;

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Largest eToro Giro snapshot move written today in Europe/Berlin.
 * Fail-soft. Does not rewrite cash or the Tag figure.
 */
export async function getCashSnapshotMove(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  now: Date = new Date(),
): Promise<CashSnapshotMove | null> {
  try {
    const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
    if (scope.filterUserIds.length === 0) return null;
    const since = new Date(now.getTime() - LOOKBACK_MS);
    return await withHouseholdLedgerDb(scope, async (db) => {
      const rows = await db
        .select({
          accountName: accounts.name,
          symbol: transactions.symbol,
          quantity: transactions.quantity,
          fxRate: transactions.fxRate,
          notes: transactions.notes,
          updatedAt: transactions.updatedAt,
        })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
            eq(transactions.transactionType, "opening_balance"),
            gte(transactions.updatedAt, since),
            like(transactions.notes, ETORO_CASH_SNAPSHOT_NOTE_LIKE),
          ),
        );
      return pickCashSnapshotMove(
        rows.flatMap((row) => {
          const quantity = num(row.quantity);
          const fxRate = num(row.fxRate);
          if (quantity == null || fxRate == null) return [];
          return [
            {
              accountName: row.accountName,
              symbol: row.symbol,
              quantity,
              fxRate,
              notes: row.notes,
              updatedAt: row.updatedAt,
            },
          ];
        }),
        now,
      );
    });
  } catch (err) {
    logger.warn("bridge.cash_snapshot_move_failed", {
      error: err instanceof Error ? err.name : "unknown",
    });
    return null;
  }
}
