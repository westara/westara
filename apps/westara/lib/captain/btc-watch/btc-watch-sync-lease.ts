import "server-only";

import { and, eq, isNull, lt, or } from "drizzle-orm";

import { withUserDb } from "@/lib/db";
import { btcWatchConnections } from "@/lib/db/domain-schema";
import {
  policyBtcWatchEsploraPaceMs,
  policyBtcWatchSyncBudgetMs,
} from "@/lib/ops/platform-policy";

/** Pace public Esplora (mempool.space) — 15–25ms bursts trigger HTTP 429. */
export function esploraPaceMs(kind: "history" | "balance" | "retry"): number {
  const base = policyBtcWatchEsploraPaceMs();
  if (kind === "retry") return Math.max(base, 200);
  if (kind === "balance") return Math.max(base, 100);
  return base;
}

export async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

/** Soft wall-clock budget for one connection sync (leave headroom under maxDuration). */
export function syncBudgetMs(): number {
  return policyBtcWatchSyncBudgetMs();
}

export function syncDeadlineMs(): number {
  return Date.now() + syncBudgetMs();
}

/** Lease TTL slightly above budget so multi-instance can't double-run. */
export function syncLeaseTtlMs(): number {
  return syncBudgetMs() + 45_000;
}

/**
 * Abort if user reconnected a different zpub/script while this sync was in flight.
 * Prevents writing stale high-water / balance / cursors onto a new key.
 */
export async function connectionStillMatchesSecrets(
  userId: string,
  connectionId: string,
  expected: { fingerprint: string; scriptType: string; accountId: string },
): Promise<boolean> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        fingerprint: btcWatchConnections.xpubFingerprint,
        scriptType: btcWatchConnections.scriptType,
        accountId: btcWatchConnections.accountId,
      })
      .from(btcWatchConnections)
      .where(
        and(
          eq(btcWatchConnections.id, connectionId),
          eq(btcWatchConnections.userId, userId),
        ),
      )
      .limit(1);
    if (!row) return false;
    return (
      row.fingerprint === expected.fingerprint &&
      row.scriptType === expected.scriptType &&
      row.accountId === expected.accountId
    );
  });
}

/** Multi-instance lock: claim connection for this runId until lease expires. */
export async function tryAcquireSyncLease(
  userId: string,
  connectionId: string,
  runId: string,
  ttlMs: number,
): Promise<boolean> {
  const now = new Date();
  const until = new Date(now.getTime() + ttlMs);
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .update(btcWatchConnections)
      .set({
        syncLeaseToken: runId,
        syncLeaseUntil: until,
        updatedAt: now,
      })
      .where(
        and(
          eq(btcWatchConnections.id, connectionId),
          eq(btcWatchConnections.userId, userId),
          or(
            isNull(btcWatchConnections.syncLeaseUntil),
            lt(btcWatchConnections.syncLeaseUntil, now),
          ),
        ),
      )
      .returning({ id: btcWatchConnections.id });
    return !!row;
  });
}

export async function releaseSyncLease(
  userId: string,
  connectionId: string,
  runId: string,
): Promise<void> {
  const now = new Date();
  await withUserDb(userId, async (db) => {
    await db
      .update(btcWatchConnections)
      .set({
        syncLeaseToken: null,
        syncLeaseUntil: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(btcWatchConnections.id, connectionId),
          eq(btcWatchConnections.userId, userId),
          eq(btcWatchConnections.syncLeaseToken, runId),
        ),
      );
  });
}

export type SyncAttemptMeta = {
  runId: string;
  startedMs: number;
  imported: number;
  addressesScanned: number;
};

export function attemptMetricsPatch(meta: SyncAttemptMeta, partial: boolean) {
  return {
    lastSyncRunId: meta.runId,
    lastSyncDurationMs: Math.max(0, Date.now() - meta.startedMs),
    lastSyncImported: meta.imported,
    lastSyncAddresses: meta.addressesScanned,
    // Clear lease in same write when possible
    syncLeaseToken: null as string | null,
    syncLeaseUntil: null as Date | null,
    ...(partial
      ? {}
      : {
          lastSuccessSyncedAt: new Date(),
        }),
  };
}
