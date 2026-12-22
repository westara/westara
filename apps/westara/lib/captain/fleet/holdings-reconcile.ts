import "server-only";

import { eq } from "drizzle-orm";
import { recordOpsEvent } from "@/lib/captain/audit/ops-audit";
import {
  buildFleetReconcile,
  fleetPositionKey,
  foldLogbookNetQuantities,
} from "@/lib/captain/fleet/fleet-reconcile-shared";
import { healCrossAccountSymbolSplitsWithDb } from "@/lib/captain/fleet/holdings-account-heal";
import { POSITION_QTY_EPSILON } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import {
  rebuildAllHoldingsWithDb,
  rebuildHoldingForSymbol,
} from "@/lib/captain/fleet/holdings-projection";
import { healWknSymbolSplitsWithDb } from "@/lib/captain/fleet/holdings-symbol-heal";
import { backfillMissingIsinsFromKnownWknWithDb } from "@/lib/captain/import/import-instruments";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import { selectIdsForShard } from "@/lib/cron/cron-fan-out-shared";
import { sanitizeCronError } from "@/lib/cron/cron-run-audit-shared";
import { listFleetUserIds } from "@/lib/db/cron-queries";
import { withDeadlockRetry } from "@/lib/db/deadlock-retry";
import { holdings, transactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export type HoldingsDriftRow = {
  accountId: string;
  symbol: string;
  holdingsQty: number;
  logbookQty: number;
  eventCount: number;
  healable: boolean;
  mismatch: boolean;
};

export type HoldingsDriftScan = {
  positions: number;
  mismatches: HoldingsDriftRow[];
  mismatchCount: number;
  healableCount: number;
};

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function classifyDriftRow(input: {
  accountId: string;
  symbol: string;
  holdingsQty: number;
  logbookQty: number;
  eventCount: number;
}): HoldingsDriftRow {
  const reconcile = buildFleetReconcile({
    fleetQuantity: input.holdingsQty,
    logbookNetQuantity: input.logbookQty,
    eventCount: input.eventCount,
  });
  const healable =
    reconcile.mismatch &&
    input.eventCount > 0 &&
    Math.abs(input.holdingsQty - input.logbookQty) > POSITION_QTY_EPSILON;

  return {
    accountId: input.accountId,
    symbol: input.symbol,
    holdingsQty: input.holdingsQty,
    logbookQty: input.logbookQty,
    eventCount: input.eventCount,
    healable,
    mismatch: reconcile.mismatch,
  };
}

export async function scanHoldingsDriftWithDb(
  db: CaptainDb,
  userId: string,
): Promise<HoldingsDriftScan> {
  const [holdingRows, txRows] = await Promise.all([
    db
      .select({
        accountId: holdings.accountId,
        symbol: holdings.symbol,
        quantity: holdings.quantity,
      })
      .from(holdings)
      .where(eq(holdings.userId, userId)),
    db
      .select({
        accountId: transactions.accountId,
        symbol: transactions.symbol,
        transactionType: transactions.transactionType,
        quantity: transactions.quantity,
        transactionDate: transactions.transactionDate,
        createdAt: transactions.createdAt,
        notes: transactions.notes,
        price: transactions.price,
        amountEur: transactions.amountEur,
        fee: transactions.fee,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId)),
  ]);

  const logbookByPosition = foldLogbookNetQuantities(txRows);
  const keys = new Set<string>();

  for (const row of holdingRows) {
    keys.add(fleetPositionKey(row.accountId, row.symbol));
  }
  for (const key of logbookByPosition.keys()) {
    keys.add(key);
  }

  const mismatches: HoldingsDriftRow[] = [];

  for (const key of keys) {
    const holding = holdingRows.find(
      (row) => fleetPositionKey(row.accountId, row.symbol) === key,
    );
    const logbook = logbookByPosition.get(key) ?? {
      netQuantity: 0,
      eventCount: 0,
    };
    const holdingsQty = num(holding?.quantity) ?? 0;

    let accountId = holding?.accountId;
    let symbol = holding?.symbol;
    if (!accountId || !symbol) {
      for (const [lbKey] of logbookByPosition) {
        if (lbKey === key) {
          const tx = txRows.find(
            (row) => fleetPositionKey(row.accountId, row.symbol) === lbKey,
          );
          if (tx) {
            accountId = tx.accountId;
            symbol = tx.symbol;
          }
          break;
        }
      }
    }
    if (!accountId || !symbol) continue;

    const drift = classifyDriftRow({
      accountId,
      symbol,
      holdingsQty,
      logbookQty: logbook.netQuantity,
      eventCount: logbook.eventCount,
    });
    if (drift.mismatch) mismatches.push(drift);
  }

  return {
    positions: keys.size,
    mismatches,
    mismatchCount: mismatches.length,
    healableCount: mismatches.filter((row) => row.healable).length,
  };
}

export async function scanHoldingsDrift(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<HoldingsDriftScan> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return {
      positions: 0,
      mismatches: [],
      mismatchCount: 0,
      healableCount: 0,
    };
  }
  return withHouseholdLedgerDb(scope, async (db) => {
    const parts: HoldingsDriftScan[] = [];
    for (const uid of scope.filterUserIds) {
      parts.push(await scanHoldingsDriftWithDb(db, uid));
    }
    const mismatches = parts.flatMap((part) => part.mismatches);
    return {
      positions: parts.reduce((n, part) => n + part.positions, 0),
      mismatches,
      mismatchCount: mismatches.length,
      healableCount: mismatches.filter((row) => row.healable).length,
    };
  });
}

async function healDriftPositionsWithDb(
  db: CaptainDb,
  userId: string,
  rows: HoldingsDriftRow[],
): Promise<number> {
  let healed = 0;
  for (const row of rows) {
    if (!row.healable) continue;
    await rebuildHoldingForSymbol(db, userId, row.accountId, row.symbol);
    healed += 1;
  }
  if (healed > 0) {
    await applyCachedPricesInDb(db, userId);
  }
  return healed;
}

export type HoldingsHealResult = {
  scanned: HoldingsDriftScan;
  healed: number;
  remaining: number;
};

export async function healHoldingsDrift(
  actorUserId: string,
  options?: { mode?: "cron" | "manual" },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<HoldingsHealResult> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const mode = options?.mode ?? "manual";

  return withDeadlockRetry(() =>
    withHouseholdLedgerWrite(scope, async (db) => {
      const wknMerged = await healWknSymbolSplitsWithDb(db, userId);
      const accountsAligned = await healCrossAccountSymbolSplitsWithDb(
        db,
        userId,
      );
      const isinsFilled = await backfillMissingIsinsFromKnownWknWithDb(
        db,
        userId,
      );
      const scanned = await scanHoldingsDriftWithDb(db, userId);
      const healed =
        wknMerged +
        accountsAligned +
        isinsFilled +
        (await healDriftPositionsWithDb(db, userId, scanned.mismatches));

      if (healed > 0 || scanned.mismatchCount > 0) {
        await recordOpsEvent({
          action: healed > 0 ? "holdings.heal" : "holdings.reconcile",
          userId: actorUserId,
          entityType: "fleet",
          metadata: {
            mode,
            writeUserId: userId,
            positions: scanned.positions,
            mismatchCount: scanned.mismatchCount,
            healableCount: scanned.healableCount,
            healed,
            isinsFilled,
            remaining: Math.max(0, scanned.healableCount - healed),
          },
        });
      }

      const after =
        healed > 0 ? await scanHoldingsDriftWithDb(db, userId) : scanned;

      return {
        scanned: after,
        healed,
        remaining: after.healableCount,
      };
    }),
  );
}

export async function rebuildAllHoldingsAudited(
  actorUserId: string,
  mode: "manual" | "cron" = "manual",
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const rebuilt = await withHouseholdLedgerWrite(scope, async (db) => {
    await healWknSymbolSplitsWithDb(db, userId);
    const isinsFilled = await backfillMissingIsinsFromKnownWknWithDb(
      db,
      userId,
    );
    const result = await rebuildAllHoldingsWithDb(db, userId);
    await applyCachedPricesInDb(db, userId);
    return { ...result, isinsFilled };
  });

  await recordOpsEvent({
    action: "holdings.rebuild",
    userId: actorUserId,
    entityType: "fleet",
    metadata: { mode, writeUserId: userId, ...rebuilt },
  });

  return rebuilt;
}

export async function reconcileAllFleetUsers(options?: {
  shard?: number;
  shards?: number;
}): Promise<{
  usersScanned: number;
  mismatchesFound: number;
  healed: number;
  usersFailed: number;
  users: Array<{ userId: string; mismatchCount: number; healed: number }>;
  shard: number;
  shards: number;
  usersTotal: number;
}> {
  const shards = Math.max(1, options?.shards ?? 1);
  const shard = options?.shard ?? 0;
  const allIds = await listFleetUserIds();
  const userIds = selectIdsForShard(allIds, shard, shards);
  let mismatchesFound = 0;
  let healed = 0;
  let usersFailed = 0;
  const users: Array<{
    userId: string;
    mismatchCount: number;
    healed: number;
  }> = [];

  for (const userId of userIds) {
    try {
      const result = await healHoldingsDrift(userId, { mode: "cron" });
      mismatchesFound += result.scanned.mismatchCount;
      healed += result.healed;
      if (result.scanned.mismatchCount > 0 || result.healed > 0) {
        users.push({
          userId,
          mismatchCount: result.scanned.mismatchCount,
          healed: result.healed,
        });
      }
    } catch (error) {
      usersFailed += 1;
      const sanitizedError = sanitizeCronError(error);
      logger.warn("holdings.reconcile.user_failed", {
        userId,
        error: sanitizedError,
      });
      reportException(error, {
        route: "/api/fleet/reconcile",
        userId,
        tags: { event: "holdings.reconcile.user_failed" },
        extras: { sanitizedError },
      });
    }
  }

  await recordOpsEvent({
    action: "holdings.reconcile",
    userId: null,
    entityType: "fleet",
    metadata: {
      usersScanned: userIds.length,
      mismatchesFound,
      healed,
      usersFailed,
      users,
      shard,
      shards,
      usersTotal: allIds.length,
    },
  });

  const summary = {
    usersScanned: userIds.length,
    mismatchesFound,
    healed,
    usersFailed,
    users,
    shard,
    shards,
    usersTotal: allIds.length,
  };

  return summary;
}
