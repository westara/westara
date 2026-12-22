import "server-only";

import { and, count, eq, inArray, isNotNull, like } from "drizzle-orm";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import { rebuildAllHoldingsWithDb } from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import {
  ibkrConnectMaxPerUser,
  isIbkrConnectNewConnectsEnabled,
} from "@/lib/captain/ibkr-connect/ibkr-connect-enabled";
import { parseIbkrFlexStatementXml } from "@/lib/captain/ibkr-connect/ibkr-connect-ingest-shared";
import {
  decryptIbkrConnectSecret,
  encryptIbkrConnectSecret,
  isIbkrConnectEncryptedBlob,
  requireIbkrConnectEncryptionOrThrow,
} from "@/lib/captain/ibkr-connect/ibkr-connect-secrets";
import type {
  IbkrConnectConnectionPublic,
  IbkrConnectPreview,
} from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import { fetchIbkrFlexStatement } from "@/lib/captain/ibkr-connect/ibkr-flex-client";
import {
  ibkrAccountLast4,
  isIbkrImportExternalRef,
  isIbkrLiveAccountId,
  isIbkrPaperAccountId,
  normalizeIbkrAccountId,
} from "@/lib/captain/import/parsers/ibkr-identity-shared";
import {
  accounts,
  ibkrConnectCashAccounts,
  ibkrConnectConnections,
  transactions,
} from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import {
  type HouseholdLedgerScope,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
  householdPersonWriteFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";

function mapPublic(
  row: typeof ibkrConnectConnections.$inferSelect,
  cashShell = false,
): IbkrConnectConnectionPublic {
  return {
    id: row.id,
    accountId: row.accountId,
    cashShell,
    accountLast4: row.accountLast4,
    queryId: row.queryId,
    status:
      row.status === "error"
        ? "error"
        : row.status === "disconnected"
          ? "disconnected"
          : "active",
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    lastError: row.lastError,
    lastImported: row.lastImported,
    lastSkipOptions: row.lastSkipOptions,
    lastSkipFutures: row.lastSkipFutures,
    lastSkipShorts: row.lastSkipShorts,
    lastSkipUnmapped: row.lastSkipUnmapped,
    openQtyGap: row.openQtyGap,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function assertRowWrite(scope: HouseholdLedgerScope, rowUserId: string): void {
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

export async function validateFlexToken(input: {
  token: string;
  queryId: string;
}): Promise<IbkrConnectPreview & { ibkrAccountId: string }> {
  const { ensurePlatformRuntimeSettingsLoaded } = await import(
    "@/lib/ops/platform-runtime-settings"
  );
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isIbkrConnectNewConnectsEnabled()) throw new Error("CONNECT_DISABLED");
  requireIbkrConnectEncryptionOrThrow();
  const token = input.token.trim();
  const queryId = input.queryId.trim();
  if (token.length < 8 || !queryId) throw new Error("TOKEN_INVALID");
  const xml = await fetchIbkrFlexStatement({
    token,
    queryId,
    periodDays: 1,
  });
  const statement = parseIbkrFlexStatementXml(xml);
  if (!statement.hasTradesSection && !statement.hasCashTransactionsSection) {
    throw new Error("QUERY_NOT_FOUND");
  }
  const live = statement.liveAccountIds[0];
  if (!live) {
    if (statement.accountIds.some(isIbkrPaperAccountId)) {
      throw new Error("PAPER_ACCOUNT_REJECTED");
    }
    throw new Error("TOKEN_INVALID");
  }
  if (!isIbkrLiveAccountId(live)) throw new Error("PAPER_ACCOUNT_REJECTED");
  const last4 = ibkrAccountLast4(live);
  return {
    accountLast4: last4,
    ibkrAccountIdMasked: `••••${last4}`,
    queryId,
    ibkrAccountId: live,
  };
}

export async function getIbkrConnectForAccount(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<IbkrConnectConnectionPublic | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const [row] = await db
      .select()
      .from(ibkrConnectConnections)
      .where(
        and(
          eq(ibkrConnectConnections.accountId, accountId),
          ledgerUserIdPredicate(
            ibkrConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    if (row) return mapPublic(row, false);
    const [child] = await db
      .select({ connectionId: ibkrConnectCashAccounts.connectionId })
      .from(ibkrConnectCashAccounts)
      .where(
        and(
          eq(ibkrConnectCashAccounts.accountId, accountId),
          ledgerUserIdPredicate(
            ibkrConnectCashAccounts.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    if (!child) return null;
    const [parent] = await db
      .select()
      .from(ibkrConnectConnections)
      .where(
        and(
          eq(ibkrConnectConnections.id, child.connectionId),
          ledgerUserIdPredicate(
            ibkrConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    return parent ? mapPublic(parent, true) : null;
  });
}

export async function listIbkrConnectForActor(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<IbkrConnectConnectionPublic[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select()
      .from(ibkrConnectConnections)
      .where(
        ledgerUserIdPredicate(
          ibkrConnectConnections.userId,
          scope.filterUserIds,
        ),
      );
    return rows.map((row) => mapPublic(row));
  });
}

export async function connectIbkr(
  actorUserId: string,
  input: {
    accountId: string;
    token: string;
    queryId: string;
    tokenExpiresAt?: string | null;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<IbkrConnectConnectionPublic> {
  const preview = await validateFlexToken({
    token: input.token,
    queryId: input.queryId,
  });
  const tokenEncrypted = encryptIbkrConnectSecret(input.token);
  if (!isIbkrConnectEncryptedBlob(tokenEncrypted)) {
    throw new Error("ENCRYPT_FAILED");
  }
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const acct = await withHouseholdLedgerDb(scope, async (db) => {
    if (scope.filterUserIds.length === 0) return null;
    const [row] = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        accountType: accounts.accountType,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, input.accountId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    return row ?? null;
  });
  if (!acct) throw new Error("ACCOUNT_NOT_FOUND");
  assertRowWrite(scope, acct.userId);
  if (acct.accountType !== "bank_portfolio") {
    throw new Error("ACCOUNT_NOT_DEPOT");
  }

  const now = new Date();
  const expires = input.tokenExpiresAt?.trim()
    ? new Date(input.tokenExpiresAt)
    : null;
  try {
    return await withHouseholdLedgerWrite(scope, async (db) => {
      const [existingOnAccount] = await db
        .select({ id: ibkrConnectConnections.id })
        .from(ibkrConnectConnections)
        .where(
          and(
            eq(ibkrConnectConnections.accountId, input.accountId),
            eq(ibkrConnectConnections.userId, acct.userId),
          ),
        )
        .limit(1);
      if (!existingOnAccount) {
        const [cnt] = await db
          .select({ n: count() })
          .from(ibkrConnectConnections)
          .where(eq(ibkrConnectConnections.userId, acct.userId));
        if ((cnt?.n ?? 0) >= ibkrConnectMaxPerUser()) {
          throw new Error("MAX_CONNECTIONS");
        }
      }
      const values = {
        userId: acct.userId,
        accountId: input.accountId,
        ibkrAccountId: preview.ibkrAccountId,
        tokenEncrypted,
        queryId: preview.queryId,
        accountLast4: preview.accountLast4,
        tokenExpiresAt:
          expires && !Number.isNaN(expires.getTime()) ? expires : null,
        status: "active" as const,
        lastError: null,
        updatedAt: now,
      };
      let row: typeof ibkrConnectConnections.$inferSelect | undefined;
      if (existingOnAccount) {
        const [updated] = await db
          .update(ibkrConnectConnections)
          .set(values)
          .where(eq(ibkrConnectConnections.id, existingOnAccount.id))
          .returning();
        row = updated;
      } else {
        const [inserted] = await db
          .insert(ibkrConnectConnections)
          .values({ ...values, createdAt: now })
          .returning();
        row = inserted;
      }
      await db
        .update(accounts)
        .set({ connectionStatus: "connected", updatedAt: now })
        .where(eq(accounts.id, input.accountId));
      if (!row) throw new Error("CONNECT_FAILED");
      logger.info("ibkr_connect.connected", {
        accountId: input.accountId.slice(0, 8),
        accountLast4: preview.accountLast4,
      });
      return mapPublic(row);
    });
  } catch (err) {
    if (isPostgresUniqueViolation(err)) {
      throw new Error("ALREADY_LINKED_ACCOUNT");
    }
    throw err;
  }
}

export type DisconnectIbkrResult = { wipedImports: number };

export async function disconnectIbkr(
  actorUserId: string,
  accountId: string,
  options?: { wipeImportedHistory?: boolean },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<DisconnectIbkrResult> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const target = await withHouseholdLedgerDb(scope, async (db) => {
    if (scope.filterUserIds.length === 0) return null;
    const [connection] = await db
      .select({ userId: ibkrConnectConnections.userId })
      .from(ibkrConnectConnections)
      .where(
        and(
          eq(ibkrConnectConnections.accountId, accountId),
          ledgerUserIdPredicate(
            ibkrConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    if (connection) return connection;
    const [acct] = await db
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, accountId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    return acct ?? null;
  });
  if (!target) return { wipedImports: 0 };
  assertRowWrite(scope, target.userId);
  const userId = target.userId;
  let wipedImports = 0;

  await withHouseholdLedgerWrite(scope, async (db) => {
    const [connection] = await db
      .select({ id: ibkrConnectConnections.id })
      .from(ibkrConnectConnections)
      .where(
        and(
          eq(ibkrConnectConnections.userId, userId),
          eq(ibkrConnectConnections.accountId, accountId),
        ),
      )
      .limit(1);
    const childRows = connection
      ? await db
          .select({ accountId: ibkrConnectCashAccounts.accountId })
          .from(ibkrConnectCashAccounts)
          .where(
            and(
              eq(ibkrConnectCashAccounts.connectionId, connection.id),
              eq(ibkrConnectCashAccounts.userId, userId),
            ),
          )
      : [];
    const childIds = childRows.map((row) => row.accountId);

    await db
      .delete(ibkrConnectConnections)
      .where(
        and(
          eq(ibkrConnectConnections.userId, userId),
          eq(ibkrConnectConnections.accountId, accountId),
        ),
      );

    if (options?.wipeImportedHistory) {
      const wipeAccountIds = [accountId, ...childIds];
      const candidates = await db
        .select({
          id: transactions.id,
          externalRef: transactions.externalRef,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            inArray(transactions.accountId, wipeAccountIds),
            isNotNull(transactions.externalRef),
            like(transactions.externalRef, "ibkr:%"),
          ),
        );
      const ids = candidates
        .filter((r) => isIbkrImportExternalRef(r.externalRef))
        .map((r) => r.id);
      if (ids.length > 0) {
        await db
          .delete(transactions)
          .where(
            and(eq(transactions.userId, userId), inArray(transactions.id, ids)),
          );
        wipedImports += ids.length;
      }
      if (childIds.length > 0) {
        const openings = await db
          .select({ id: transactions.id })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              inArray(transactions.accountId, childIds),
              eq(transactions.transactionType, "opening_balance"),
            ),
          );
        if (openings.length > 0) {
          await db.delete(transactions).where(
            and(
              eq(transactions.userId, userId),
              inArray(
                transactions.id,
                openings.map((row) => row.id),
              ),
            ),
          );
          wipedImports += openings.length;
        }
      }
      if (wipedImports > 0) {
        await rebuildAllHoldingsWithDb(db, userId);
      }
    }

    await syncAccountConnectionStatusFromLiveSources(db, userId, accountId);
    for (const childId of childIds) {
      await syncAccountConnectionStatusFromLiveSources(db, userId, childId);
    }
  });

  await revalidateFleetBridgeCachesForActorAndOwner(userId, userId);
  logger.info("ibkr_connect.disconnected", {
    accountId: accountId.slice(0, 8),
    wipedImports,
  });
  return { wipedImports };
}

export async function loadIbkrConnectSecrets(
  actorUserId: string,
  connectionId: string,
): Promise<{
  row: typeof ibkrConnectConnections.$inferSelect;
  token: string;
}> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, {
    kind: "all",
  });
  const row = await withHouseholdLedgerDb(scope, async (db) => {
    const [found] = await db
      .select()
      .from(ibkrConnectConnections)
      .where(
        and(
          eq(ibkrConnectConnections.id, connectionId),
          ledgerUserIdPredicate(
            ibkrConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) throw new Error("CONNECTION_NOT_FOUND");
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId: row.userId,
      filter: householdPersonWriteFilter(row.userId),
    })
  ) {
    throw new HouseholdWriteAccessError();
  }
  return { row, token: decryptIbkrConnectSecret(row.tokenEncrypted) };
}

export { normalizeIbkrAccountId };
