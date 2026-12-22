import "server-only";

import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  like,
  lte,
  not,
  or,
  sql,
} from "drizzle-orm";
import { requireAccountAggregationAdapter } from "@/lib/captain/account-aggregation/account-aggregation";
import {
  assertBankOpenBanking,
  listBankAisConnections,
  setCaptainAccountAisStatus,
  updateConnection,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";
import {
  BANK_AIS_DISCONNECT_AUDIT_ACTION,
  BANK_AIS_REVOKE_MANUAL_PREFIX,
  BANK_AIS_VENDOR_REVOKE_DELAY_MS,
  type BankAisDisconnectEvent,
  bankAisDisconnectUndoUntil,
  bankAisVendorRevokeIsGone,
  nextBankAisRevokeRetry,
  parseBankAisRevokeAttempts,
} from "@/lib/captain/bank-ais/bank-ais-disconnect-shared";
import {
  BANK_AIS_MAP_SKIPPED,
  bankAisIsSameVendorGroup,
  bankAisVendorRef,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { auditLog, bankAisConnections } from "@/lib/db/domain-schema";
import { notDemoUserSql } from "@/lib/demo/not-demo-tenant-sql";
import {
  type HouseholdLedgerScope,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";

async function recordDisconnectAudit(input: {
  userId: string;
  connectionId: string;
  event: BankAisDisconnectEvent;
  provider: string;
  remoteCount?: number;
  accountCount?: number;
}): Promise<void> {
  try {
    await withUserDb(input.userId, async (db) => {
      await db.insert(auditLog).values({
        userId: input.userId,
        action: BANK_AIS_DISCONNECT_AUDIT_ACTION,
        entityType: "bank_ais_connection",
        entityId: input.connectionId,
        metadata: {
          event: input.event,
          provider: input.provider,
          ...(input.remoteCount != null
            ? { remoteCount: input.remoteCount }
            : {}),
          ...(input.accountCount != null
            ? { accountCount: input.accountCount }
            : {}),
        },
      });
    });
  } catch (err) {
    logger.warn("bank_ais.disconnect_audit_failed", {
      event: input.event,
      message: err instanceof Error ? err.message.slice(0, 180) : "error",
    });
  }
}

function assertWrite(scope: HouseholdLedgerScope, rowUserId: string): void {
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId,
      filter: scope.filter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }
}

export async function bankAisConnectionOwnerUserId(
  scope: HouseholdLedgerScope,
  connectionId: string,
): Promise<string | null> {
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const [row] = await db
      .select({ userId: bankAisConnections.userId })
      .from(bankAisConnections)
      .where(
        and(
          eq(bankAisConnections.id, connectionId),
          ledgerUserIdPredicate(bankAisConnections.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    return row?.userId ?? null;
  });
}

export async function unlinkBankAisAccountFromVendorGroup(
  actorUserId: string,
  connectionId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ unlinked: number }> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const listed = await listBankAisConnections(actorUserId, personFilter);
  const origin =
    listed.find((row) => row.id === connectionId) ??
    listed.find(
      (row) => row.accountId === accountId && row.status !== "revoked",
    );
  if (!origin) throw new Error("CONNECTION_NOT_FOUND");
  const ownerUserId = await bankAisConnectionOwnerUserId(scope, origin.id);
  if (!ownerUserId) throw new Error("CONNECTION_NOT_FOUND");
  assertWrite(scope, ownerUserId);

  const hostId = accountId.trim();
  const onHost = listed.filter(
    (row) =>
      row.accountId === hostId &&
      row.status !== "revoked" &&
      bankAisIsSameVendorGroup(origin, row),
  );
  if (onHost.length === 0) {
    return { unlinked: 0 };
  }

  for (const remote of onHost) {
    await updateConnection(ownerUserId, remote.id, {
      accountId: null,
      lastError: BANK_AIS_MAP_SKIPPED,
    });
  }
  await setCaptainAccountAisStatus(ownerUserId, hostId);

  await recordDisconnectAudit({
    userId: ownerUserId,
    connectionId: origin.id,
    event: "unlinked_account",
    provider: origin.provider,
    remoteCount: onHost.length,
    accountCount: 1,
  });

  return { unlinked: onHost.length };
}

export async function undoScheduledBankAisDisconnect(
  actorUserId: string,
  connectionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ restored: number }> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const listed = await listBankAisConnections(actorUserId, personFilter);
  const origin = listed.find((row) => row.id === connectionId);
  if (!origin) throw new Error("CONNECTION_NOT_FOUND");
  const ownerUserId = await bankAisConnectionOwnerUserId(scope, origin.id);
  if (!ownerUserId) throw new Error("CONNECTION_NOT_FOUND");
  assertWrite(scope, ownerUserId);
  throw new Error("DISCONNECT_UNDO_EXPIRED");
}

export async function finalizeDueBankAisVendorRevokes(): Promise<{
  scanned: number;
  revoked: number;
  failed: number;
  manualReview: number;
}> {
  const due = await withOwnerDb(async (db) =>
    db
      .select({
        id: bankAisConnections.id,
        userId: bankAisConnections.userId,
        provider: bankAisConnections.provider,
        vendorConnectionId: bankAisConnections.vendorConnectionId,
        requisitionId: bankAisConnections.requisitionId,
        disconnectScheduledAt: bankAisConnections.disconnectScheduledAt,
        lastError: bankAisConnections.lastError,
      })
      .from(bankAisConnections)
      .where(
        and(
          eq(bankAisConnections.status, "revoked"),
          isNotNull(bankAisConnections.disconnectScheduledAt),
          lte(bankAisConnections.disconnectScheduledAt, new Date()),
          notDemoUserSql(sql`${bankAisConnections.userId}`),
          or(
            isNull(bankAisConnections.lastError),
            not(
              like(
                bankAisConnections.lastError,
                `${BANK_AIS_REVOKE_MANUAL_PREFIX}%`,
              ),
            ),
          ),
        ),
      )
      .limit(200),
  );

  const groups = new Map<string, (typeof due)[number][]>();
  for (const row of due) {
    const key = `${row.userId}:${row.vendorConnectionId ?? row.requisitionId}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  let revoked = 0;
  let failed = 0;
  let manualReview = 0;
  for (const rows of groups.values()) {
    const head = rows[0];
    if (!head) continue;
    const ids = rows.map((row) => row.id);
    const clearSchedule = async () => {
      await withOwnerDb(async (db) => {
        await db
          .update(bankAisConnections)
          .set({
            disconnectScheduledAt: null,
            // Clear only our own retry marker; keep any other lastError.
            lastError: sql`case when ${bankAisConnections.lastError} like 'VENDOR_REVOKE_%' then null else ${bankAisConnections.lastError} end`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(bankAisConnections.userId, head.userId),
              inArray(bankAisConnections.id, ids),
            ),
          );
      });
      await recordDisconnectAudit({
        userId: head.userId,
        connectionId: head.id,
        event: "vendor_revoked",
        provider: head.provider,
        remoteCount: rows.length,
      });
    };
    try {
      const adapter = requireAccountAggregationAdapter(head.provider);
      await adapter.revoke(bankAisVendorRef(head), { userId: head.userId });
      await clearSchedule();
      revoked += 1;
    } catch (err) {
      if (bankAisVendorRevokeIsGone(err)) {
        await clearSchedule();
        revoked += 1;
        continue;
      }
      failed += 1;
      const attempts = parseBankAisRevokeAttempts(head.lastError);
      const code = err instanceof Error ? err.message : String(err);
      const next = nextBankAisRevokeRetry({
        attempts,
        now: new Date(),
        code,
      });
      await withOwnerDb(async (db) => {
        await db
          .update(bankAisConnections)
          .set({
            lastError: next.lastError,
            ...(next.manual ? {} : { disconnectScheduledAt: next.nextAt }),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(bankAisConnections.userId, head.userId),
              inArray(bankAisConnections.id, ids),
            ),
          );
      });
      if (next.manual) {
        manualReview += 1;
        logger.info("bank_ais.vendor_revoke_manual_review", {
          userId: head.userId.slice(0, 8),
          attempts: attempts + 1,
          code: code.slice(0, 40),
        });
      } else {
        logger.info("bank_ais.vendor_revoke_backoff", {
          userId: head.userId.slice(0, 8),
          attempts: attempts + 1,
          code: code.slice(0, 40),
        });
      }
    }
  }

  return { scanned: due.length, revoked, failed, manualReview };
}

export function bankAisDisconnectUndoUntilIso(
  scheduledAtIso: string | null | undefined,
): string | null {
  if (!scheduledAtIso) return null;
  const scheduled = Date.parse(scheduledAtIso);
  if (!Number.isFinite(scheduled)) return null;
  return bankAisDisconnectUndoUntil(new Date(scheduled)).toISOString();
}

export { BANK_AIS_VENDOR_REVOKE_DELAY_MS };
