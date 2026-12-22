import "server-only";

import {
  and,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  or,
  sql,
} from "drizzle-orm";
import {
  isEtoroConnectNewConnectsEnabled,
  isEtoroConnectSyncEnabled,
} from "@/lib/captain/etoro-connect/etoro-connect-enabled";
import { etoroConnectErrorLooksLikeMigration } from "@/lib/captain/etoro-connect/etoro-connect-error-shared";
import { ETORO_CONNECT_PARTIAL_CODE } from "@/lib/captain/etoro-connect/etoro-connect-shared";
import { withOwnerDb } from "@/lib/db";
import { etoroConnectConnections } from "@/lib/db/domain-schema";
import {
  bucketEtoroConnectLastError,
  buildOpsEtoroConnectPlatformDetail,
  ETORO_CONNECT_STALE_SYNC_HOURS,
  type OpsEtoroConnectPlatformSummary,
} from "@/lib/ops/etoro-connect-ops-shared";
import { createOpsSliceCache } from "@/lib/ops/ops-slice-cache";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

const etoroConnectCache =
  createOpsSliceCache<OpsEtoroConnectPlatformSummary>(45_000);

export function clearOpsEtoroConnectCache(): void {
  etoroConnectCache.clear();
}

/**
 * eToro Read-key connect posture — owner DB counts, env flags.
 * Never keys, CID, or usernames.
 */
async function computeEtoroConnectPlatformSummary(): Promise<OpsEtoroConnectPlatformSummary> {
  await ensurePlatformRuntimeSettingsLoaded();
  const connectEnabled = isEtoroConnectNewConnectsEnabled();
  const syncEnabled = isEtoroConnectSyncEnabled();
  const { integrationSecretsEncryptionEnabled } = await import(
    "@/lib/crypto/integration-secrets"
  );
  const encryptionConfigured = integrationSecretsEncryptionEnabled();

  let connectionCount = 0;
  let activeCount = 0;
  let errorCount = 0;
  let disconnectedCount = 0;
  let partialCount = 0;
  let staleActiveCount = 0;
  let neverSyncedCount = 0;
  let leaseInFlightCount = 0;
  let userCount = 0;
  let lastSyncedAt: string | null = null;
  let migrationRequired = false;
  const errorBucketMap = new Map<string, number>();

  if (process.env.DATABASE_URL) {
    try {
      await withOwnerDb(async (db) => {
        const staleBefore = new Date(
          Date.now() - ETORO_CONNECT_STALE_SYNC_HOURS * 60 * 60_000,
        );
        const now = new Date();
        const [
          statusRows,
          userRows,
          partialRows,
          staleRows,
          neverRows,
          errorGroupRows,
          leaseRows,
          lastSyncRows,
        ] = await Promise.all([
          db
            .select({
              status: etoroConnectConnections.status,
              n: count(),
            })
            .from(etoroConnectConnections)
            .groupBy(etoroConnectConnections.status),
          db
            .selectDistinct({ userId: etoroConnectConnections.userId })
            .from(etoroConnectConnections),
          db
            .select({ n: count() })
            .from(etoroConnectConnections)
            .where(
              and(
                eq(etoroConnectConnections.status, "active"),
                eq(
                  etoroConnectConnections.lastError,
                  ETORO_CONNECT_PARTIAL_CODE,
                ),
              ),
            ),
          db
            .select({ n: count() })
            .from(etoroConnectConnections)
            .where(
              and(
                eq(etoroConnectConnections.status, "active"),
                or(
                  isNull(etoroConnectConnections.lastSyncedAt),
                  lt(etoroConnectConnections.lastSyncedAt, staleBefore),
                ),
              ),
            ),
          db
            .select({ n: count() })
            .from(etoroConnectConnections)
            .where(
              and(
                inArray(etoroConnectConnections.status, ["active", "error"]),
                isNull(etoroConnectConnections.lastSyncedAt),
              ),
            ),
          db
            .select({
              lastError: etoroConnectConnections.lastError,
              n: count(),
            })
            .from(etoroConnectConnections)
            .where(isNotNull(etoroConnectConnections.lastError))
            .groupBy(etoroConnectConnections.lastError)
            .orderBy(sql`count(*) desc`)
            .limit(24),
          db
            .select({ n: count() })
            .from(etoroConnectConnections)
            .where(
              and(
                isNotNull(etoroConnectConnections.syncLeaseUntil),
                sql`${etoroConnectConnections.syncLeaseUntil} > ${now}`,
              ),
            ),
          db
            .select({
              at: max(etoroConnectConnections.lastSyncedAt),
            })
            .from(etoroConnectConnections),
        ]);

        for (const row of statusRows) {
          const n = Number(row.n) || 0;
          connectionCount += n;
          if (row.status === "active") activeCount += n;
          else if (row.status === "error") errorCount += n;
          else if (row.status === "disconnected") disconnectedCount += n;
        }
        userCount = userRows.length;
        partialCount = Number(partialRows[0]?.n) || 0;
        staleActiveCount = Number(staleRows[0]?.n) || 0;
        neverSyncedCount = Number(neverRows[0]?.n) || 0;
        leaseInFlightCount = Number(leaseRows[0]?.n) || 0;
        const lastSync = lastSyncRows[0]?.at;
        lastSyncedAt =
          lastSync instanceof Date
            ? lastSync.toISOString()
            : lastSync
              ? new Date(lastSync).toISOString()
              : null;
        if (lastSyncedAt && Number.isNaN(Date.parse(lastSyncedAt))) {
          lastSyncedAt = null;
        }
        for (const row of errorGroupRows) {
          const bucket = bucketEtoroConnectLastError(row.lastError);
          if (!bucket) continue;
          const n = Number(row.n) || 0;
          errorBucketMap.set(bucket, (errorBucketMap.get(bucket) ?? 0) + n);
        }
      });
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (etoroConnectErrorLooksLikeMigration(raw)) {
        migrationRequired = true;
      } else {
        throw err;
      }
    }
  }

  const topErrorBuckets = [...errorBucketMap.entries()]
    .map(([label, n]) => ({ label, count: n }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const counts = {
    connectEnabled,
    syncEnabled,
    encryptionConfigured,
    migrationRequired,
    connectionCount,
    activeCount,
    errorCount,
    disconnectedCount,
    partialCount,
    staleActiveCount,
    neverSyncedCount,
    userCount,
    leaseInFlightCount,
    lastSyncedAt,
    topErrorBuckets,
  };
  const { status, detail } = buildOpsEtoroConnectPlatformDetail(counts);
  return { ...counts, status, detail };
}

export async function loadEtoroConnectPlatformSummary(options?: {
  forceRefresh?: boolean;
}): Promise<OpsEtoroConnectPlatformSummary> {
  return etoroConnectCache.get(computeEtoroConnectPlatformSummary, options);
}
