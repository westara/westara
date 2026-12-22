import "server-only";

import { and, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { setCaptainAccountAisStatus } from "@/lib/captain/bank-ais/bank-ais-connection-store";
import {
  bankAisRemoteFeedsActuals,
  bankAisRemoteFeedsLogbook,
  parseBankAisRemoteKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { bankAisConnections } from "@/lib/db/domain-schema";
import { notDemoUserSql } from "@/lib/demo/not-demo-tenant-sql";

/** Linked remotes the daily cron may Holen. Soft-expires past consents first. */
export async function listLinkedConnectionsForCron(): Promise<
  Array<{ userId: string; connectionId: string; provider: string }>
> {
  const { withOwnerDb } = await import("@/lib/db");
  return withOwnerDb(async (db) => {
    const now = new Date();
    const expired = await db
      .update(bankAisConnections)
      .set({
        status: "expired",
        lastError: "Consent expired — reconnect your bank",
        updatedAt: now,
      })
      .where(
        and(
          eq(bankAisConnections.status, "linked"),
          isNotNull(bankAisConnections.accessExpiresAt),
          lte(bankAisConnections.accessExpiresAt, now),
          notDemoUserSql(sql`${bankAisConnections.userId}`),
        ),
      )
      .returning({
        userId: bankAisConnections.userId,
        accountId: bankAisConnections.accountId,
      });

    for (const row of expired) {
      if (!row.accountId) continue;
      try {
        await setCaptainAccountAisStatus(row.userId, row.accountId);
      } catch {
        // per-tenant RLS edge — ignore; next user-facing sync will set error
      }
    }

    const rows = await db
      .select({
        userId: bankAisConnections.userId,
        id: bankAisConnections.id,
        provider: bankAisConnections.provider,
        lastSyncedAt: bankAisConnections.lastSyncedAt,
        accessExpiresAt: bankAisConnections.accessExpiresAt,
        remoteKind: bankAisConnections.remoteKind,
      })
      .from(bankAisConnections)
      .where(
        and(
          eq(bankAisConnections.status, "linked"),
          isNotNull(bankAisConnections.accountId),
          isNull(bankAisConnections.disconnectScheduledAt),
          notDemoUserSql(sql`${bankAisConnections.userId}`),
        ),
      )
      .limit(200);

    const nowMs = now.getTime();
    const minIntervalMs = 12 * 60 * 60 * 1000;
    return rows
      .filter((row) => {
        const kind = parseBankAisRemoteKind(row.remoteKind);
        if (
          !bankAisRemoteFeedsActuals(kind) &&
          !bankAisRemoteFeedsLogbook(kind)
        ) {
          return false;
        }
        if (row.accessExpiresAt && row.accessExpiresAt.getTime() <= nowMs) {
          return false;
        }
        if (!row.lastSyncedAt) return true;
        return nowMs - row.lastSyncedAt.getTime() >= minIntervalMs;
      })
      .map((row) => ({
        userId: row.userId,
        connectionId: row.id,
        provider: row.provider,
      }));
  });
}
