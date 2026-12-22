import "server-only";

import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

/**
 * Bitcoin watch-only sync: multi-tick gap history → UTXO balance → logbook.
 * Bitcoin mainnet only.
 *
 * History can span multiple cron/manual ticks via scan_*_cursor columns.
 * Balance + reconcile only run after both receive and change history complete.
 */

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  btcWatchLogInfo,
  btcWatchLogWarn,
} from "@/lib/captain/btc-watch/btc-watch-log";
import { btcWatchErrorCode } from "@/lib/captain/btc-watch/btc-watch-observability-shared";
import {
  loadBtcWatchSecrets,
  resolveBtcWatchConnectionWriteOwner,
} from "@/lib/captain/btc-watch/btc-watch-service";
import {
  type BtcWatchSyncResult,
  runBtcWatchSyncBody,
} from "@/lib/captain/btc-watch/btc-watch-sync-body";
import {
  releaseSyncLease,
  syncBudgetMs,
  syncLeaseTtlMs,
  tryAcquireSyncLease,
} from "@/lib/captain/btc-watch/btc-watch-sync-lease";
import { esploraTransportLogFields } from "@/lib/captain/btc-watch/esplora-balance-busy-shared";
import { isBtcWatchSyncEnabled } from "@/lib/captain/btc-watch/esplora-client";
import { withServiceDb, withUserDb } from "@/lib/db";
import { accounts, btcWatchConnections } from "@/lib/db/domain-schema";
import { demoOwnerSkipsVendor } from "@/lib/demo/demo-vendor-guard";
import { notDemoUserSql } from "@/lib/demo/not-demo-tenant-sql";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type { BtcWatchSyncResult } from "@/lib/captain/btc-watch/btc-watch-sync-body";

/** Prevent concurrent syncs for the same connection (manual + cron). */
const syncInFlight = new Map<string, Promise<BtcWatchSyncResult>>();

export async function syncBtcWatchConnection(
  actorUserId: string,
  connectionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BtcWatchSyncResult> {
  if (await demoOwnerSkipsVendor(actorUserId)) {
    return {
      connectionId,
      accountId: "",
      balanceSats: "0",
      imported: 0,
      skipped: 0,
      addressesScanned: 0,
      partial: false,
      runId: "",
      durationMs: 0,
    };
  }
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isBtcWatchSyncEnabled()) throw new Error("BTC_WATCH_DISABLED");

  const existing = syncInFlight.get(connectionId);
  if (existing) {
    return existing;
  }

  const runId = crypto.randomUUID();
  const startedMs = Date.now();
  const run = syncBtcWatchConnectionUnlocked(
    actorUserId,
    connectionId,
    runId,
    startedMs,
    personFilter,
  ).finally(() => {
    syncInFlight.delete(connectionId);
  });
  syncInFlight.set(connectionId, run);
  return run;
}

async function syncBtcWatchConnectionUnlocked(
  actorUserId: string,
  connectionId: string,
  runId: string,
  startedMs: number,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BtcWatchSyncResult> {
  const owner = await resolveBtcWatchConnectionWriteOwner(
    actorUserId,
    { connectionId },
    personFilter,
  );
  if (!owner) throw new Error("CONNECTION_NOT_FOUND");
  const userId = owner.userId;
  let leaseHeld = false;
  let secrets: Awaited<ReturnType<typeof loadBtcWatchSecrets>>;
  try {
    secrets = await loadBtcWatchSecrets(userId, connectionId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "LOAD_SECRETS_FAILED";
    btcWatchLogWarn("secrets_load_failed", {
      runId,
      connectionId,
      userId,
      errorCode: btcWatchErrorCode(msg),
      err: msg,
    });
    try {
      await markBtcWatchSyncError(userId, connectionId, msg);
    } catch {
      /* ignore */
    }
    throw err;
  }
  if (!secrets) throw new Error("CONNECTION_NOT_FOUND");

  try {
    const acquired = await tryAcquireSyncLease(
      userId,
      connectionId,
      runId,
      syncLeaseTtlMs(),
    );
    if (!acquired) {
      btcWatchLogInfo("sync_lease_busy", {
        runId,
        connectionId,
        userId,
        accountId: secrets.row.accountId,
      });
      throw new Error("SYNC_IN_PROGRESS");
    }
    leaseHeld = true;

    btcWatchLogInfo("sync_start", {
      runId,
      connectionId,
      userId,
      accountId: secrets.row.accountId,
      budgetMs: syncBudgetMs(),
    });

    const result = await runBtcWatchSyncBody(
      userId,
      connectionId,
      secrets,
      runId,
      startedMs,
    );

    btcWatchLogInfo(result.partial ? "sync_partial" : "sync_success", {
      runId,
      connectionId,
      userId,
      accountId: result.accountId,
      imported: result.imported,
      addressesScanned: result.addressesScanned,
      durationMs: result.durationMs,
      partial: result.partial,
    });
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "SYNC_FAILED";
    btcWatchLogWarn("sync_failed", {
      runId,
      connectionId,
      userId,
      errorCode: btcWatchErrorCode(msg),
      ...esploraTransportLogFields(err),
      err: msg,
      durationMs: Date.now() - startedMs,
    });
    // Do not stamp error on a connection that was re-keyed mid-flight —
    // reconnect already wrote active + new secrets.
    if (
      msg !== "STALE_CONNECTION" &&
      msg !== "SYNC_IN_PROGRESS" &&
      msg !== "CONNECTION_NOT_FOUND"
    ) {
      try {
        await markBtcWatchSyncError(userId, connectionId, msg);
      } catch {
        /* ignore */
      }
    }
    throw err;
  } finally {
    if (leaseHeld) {
      try {
        await releaseSyncLease(userId, connectionId, runId);
      } catch {
        /* ignore */
      }
    }
  }
}

export async function syncBtcWatchForAccount(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BtcWatchSyncResult> {
  const owner = await resolveBtcWatchConnectionWriteOwner(
    actorUserId,
    { accountId },
    personFilter,
  );
  if (!owner) throw new Error("CONNECTION_NOT_FOUND");
  return syncBtcWatchConnection(actorUserId, owner.connectionId, personFilter);
}

export type BtcWatchCronItem = {
  userId: string;
  connectionId: string;
};

/**
 * Active + error (retry flaky indexers). Prefer partial multi-tick, then errors,
 * then oldest last_synced so no connection starves.
 */
export async function listActiveBtcWatchForCron(
  limit = 40,
): Promise<BtcWatchCronItem[]> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        userId: btcWatchConnections.userId,
        connectionId: btcWatchConnections.id,
      })
      .from(btcWatchConnections)
      .where(
        and(
          inArray(btcWatchConnections.status, ["active", "error"]),
          notDemoUserSql(sql`${btcWatchConnections.userId}`),
        ),
      )
      .orderBy(
        // 0 = multi-tick partial (active + last_error), 1 = error retry, 2 = healthy idle
        sql`CASE
          WHEN ${btcWatchConnections.status} = 'active' AND ${btcWatchConnections.lastError} IS NOT NULL THEN 0
          WHEN ${btcWatchConnections.status} = 'error' THEN 1
          ELSE 2
        END`,
        sql`${btcWatchConnections.lastSyncedAt} ASC NULLS FIRST`,
        asc(btcWatchConnections.createdAt),
      )
      .limit(limit);
    return rows.map((r) => ({
      userId: r.userId,
      connectionId: r.connectionId,
    }));
  });
}

export async function markBtcWatchSyncError(
  userId: string,
  connectionId: string,
  message: string,
): Promise<void> {
  await withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ accountId: btcWatchConnections.accountId })
      .from(btcWatchConnections)
      .where(
        and(
          eq(btcWatchConnections.id, connectionId),
          eq(btcWatchConnections.userId, userId),
        ),
      )
      .limit(1);
    await db
      .update(btcWatchConnections)
      .set({
        status: "error",
        lastError: message.slice(0, 280),
        updatedAt: new Date(),
      })
      .where(eq(btcWatchConnections.id, connectionId));
    if (row) {
      await db
        .update(accounts)
        .set({ connectionStatus: "error", updatedAt: new Date() })
        .where(eq(accounts.id, row.accountId));
    }
  });
}
