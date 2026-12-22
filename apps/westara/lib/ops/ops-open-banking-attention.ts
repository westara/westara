import "server-only";

import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lte,
  max,
  or,
  sql,
} from "drizzle-orm";

import {
  aisHolenRemoteCountsTowardStaleBookings,
  aisHolenStaleEligibleSince,
  tallyStaleAisHolenRemotes,
} from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import { healAbandonedIncompleteAisConsents } from "@/lib/captain/bank-ais/bank-ais-incomplete-consent";
import {
  BANK_AIS_ADD_SCOPE_PENDING_LIKE,
  BANK_AIS_REAUTH_WARN_DAYS,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { bankAisConnections, budgetTransactions } from "@/lib/db/domain-schema";
import { households } from "@/lib/db/schema";
import {
  notDemoHouseholdSql,
  notDemoUserSql,
} from "@/lib/demo/not-demo-tenant-sql";
import {
  buildOpsOpenBankingAttentionRows,
  OPS_OPEN_BANKING_ATTENTION_LIMIT,
  OPS_OPEN_BANKING_CONNECTION_SCAN_CAP,
  type OpsOpenBankingAttentionRow,
} from "@/lib/ops/ops-open-banking-attention-shared";

/**
 * Hosted cash remotes whose Holen stamp can still look false-green.
 * Never-synced rows cannot be stale (`aisHolenLooksStale`); leaving them
 * in a DESC NULLS FIRST scan filled the 400-row cap with the wrong set.
 */
export function opsOpenBankingStaleHolenScanWhere(now: Date) {
  return and(
    eq(bankAisConnections.status, "linked"),
    isNotNull(bankAisConnections.accountId),
    isNotNull(bankAisConnections.lastSyncedAt),
    gte(bankAisConnections.lastSyncedAt, aisHolenStaleEligibleSince(now)),
    or(
      isNull(bankAisConnections.remoteKind),
      inArray(bankAisConnections.remoteKind, ["cash", "savings", "card"]),
    ),
  );
}

export type OpsOpenBankingAttentionSnapshot = {
  rows: OpsOpenBankingAttentionRow[];
  truncated: boolean;
};

/**
 * Households whose AIS connections need a captain (live error, expired,
 * incomplete form, extra-type miss, reauth soon, or stale Holen bookings).
 * Metadata only — no IBANs, amounts, or bank names.
 */
export async function listOpsOpenBankingAttention(
  now: Date = new Date(),
): Promise<OpsOpenBankingAttentionSnapshot> {
  const warnUntil = new Date(
    now.getTime() + BANK_AIS_REAUTH_WARN_DAYS * 24 * 60 * 60 * 1000,
  );

  await healAbandonedIncompleteAisConsents({ now }).catch(() => 0);

  return withServiceDb(async (db) => {
    const notDemoAis = notDemoUserSql(sql`${bankAisConnections.userId}`);
    const [connections, cashLinked] = await Promise.all([
      db
        .select({
          userId: bankAisConnections.userId,
          status: bankAisConnections.status,
          accessExpiresAt: bankAisConnections.accessExpiresAt,
          lastSyncedAt: bankAisConnections.lastSyncedAt,
          lastError: bankAisConnections.lastError,
          vendorConnectionId: bankAisConnections.vendorConnectionId,
          accountId: bankAisConnections.accountId,
          providerAccountId: bankAisConnections.providerAccountId,
          updatedAt: bankAisConnections.updatedAt,
        })
        .from(bankAisConnections)
        .where(
          and(
            or(
              inArray(bankAisConnections.status, ["error", "expired"]),
              and(
                eq(bankAisConnections.status, "linked"),
                isNotNull(bankAisConnections.accessExpiresAt),
                lte(bankAisConnections.accessExpiresAt, warnUntil),
              ),
              and(
                eq(bankAisConnections.status, "linked"),
                like(
                  bankAisConnections.lastError,
                  BANK_AIS_ADD_SCOPE_PENDING_LIKE,
                ),
              ),
            ),
            notDemoAis,
          ),
        )
        .limit(OPS_OPEN_BANKING_CONNECTION_SCAN_CAP),
      db
        .select({
          userId: bankAisConnections.userId,
          accountId: bankAisConnections.accountId,
          lastSyncedAt: bankAisConnections.lastSyncedAt,
          remoteKind: bankAisConnections.remoteKind,
        })
        .from(bankAisConnections)
        .where(and(opsOpenBankingStaleHolenScanWhere(now), notDemoAis))
        .orderBy(desc(bankAisConnections.lastSyncedAt))
        .limit(OPS_OPEN_BANKING_CONNECTION_SCAN_CAP),
    ]);

    const staleHosts = cashLinked.filter((row) =>
      aisHolenRemoteCountsTowardStaleBookings(row),
    );
    const hostIds = [
      ...new Set(
        staleHosts
          .map((row) => row.accountId)
          .filter((id): id is string => Boolean(id?.trim())),
      ),
    ];
    const latestByAccount = new Map<string, string>();
    if (hostIds.length > 0) {
      const latestRows = await db
        .select({
          accountId: budgetTransactions.accountId,
          latest: max(budgetTransactions.date),
        })
        .from(budgetTransactions)
        .where(
          and(
            inArray(budgetTransactions.accountId, hostIds),
            like(budgetTransactions.importHash, "bankais:%"),
          ),
        )
        .groupBy(budgetTransactions.accountId);
      for (const row of latestRows) {
        if (row.accountId && row.latest) {
          latestByAccount.set(row.accountId, String(row.latest));
        }
      }
    }
    const staleTally = tallyStaleAisHolenRemotes(
      staleHosts,
      latestByAccount,
      now,
    );
    const staleCountByUser = staleTally.byUserId;

    const userIds = [
      ...new Set([
        ...connections.map((row) => row.userId),
        ...staleCountByUser.keys(),
      ]),
    ];
    if (userIds.length === 0) {
      return { rows: [], truncated: false };
    }

    const householdRows = await db
      .select({
        ownerUserId: households.ownerId,
        householdId: households.id,
        householdName: households.name,
        ownerEmail: users.email,
        createdAt: households.createdAt,
      })
      .from(households)
      .innerJoin(users, eq(households.ownerId, users.id))
      .where(
        and(
          inArray(households.ownerId, userIds),
          notDemoHouseholdSql(sql`${households.id}`),
        ),
      );

    const newestByOwner = new Map<string, (typeof householdRows)[number]>();
    for (const row of householdRows) {
      const existing = newestByOwner.get(row.ownerUserId);
      if (!existing || row.createdAt > existing.createdAt) {
        newestByOwner.set(row.ownerUserId, row);
      }
    }

    const linkedCountRows = await db
      .select({
        userId: bankAisConnections.userId,
        n: count(),
      })
      .from(bankAisConnections)
      .where(
        and(
          inArray(bankAisConnections.userId, userIds),
          eq(bankAisConnections.status, "linked"),
          notDemoAis,
        ),
      )
      .groupBy(bankAisConnections.userId);
    const linkedCountByUser = new Map<string, number>();
    for (const row of linkedCountRows) {
      linkedCountByUser.set(row.userId, Number(row.n));
    }

    const aggregated = buildOpsOpenBankingAttentionRows(
      connections.map((row) => ({
        userId: row.userId,
        status: row.status,
        accessExpiresAt: row.accessExpiresAt?.toISOString() ?? null,
        lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
        lastError: row.lastError,
        vendorConnectionId: row.vendorConnectionId,
        accountId: row.accountId,
        providerAccountId: row.providerAccountId,
        updatedAt: row.updatedAt,
      })),
      [...newestByOwner.values()].map((row) => ({
        ownerUserId: row.ownerUserId,
        householdId: row.householdId,
        householdName: row.householdName,
        ownerEmail: row.ownerEmail ?? "",
      })),
      now,
      OPS_OPEN_BANKING_ATTENTION_LIMIT,
      linkedCountByUser,
      staleCountByUser,
      staleTally.lastSyncedAtByUserId,
    );

    return {
      rows: aggregated.rows,
      truncated:
        aggregated.truncated ||
        connections.length >= OPS_OPEN_BANKING_CONNECTION_SCAN_CAP ||
        cashLinked.length >= OPS_OPEN_BANKING_CONNECTION_SCAN_CAP,
    };
  });
}
