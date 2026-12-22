import "server-only";

import { and, count, eq, inArray, isNotNull, like } from "drizzle-orm";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import { fetchEtoroMe } from "@/lib/captain/etoro-connect/etoro-client";
import { ETORO_COPY_VENDOR_ID } from "@/lib/captain/etoro-connect/etoro-connect-copy";
import {
  etoroConnectMaxPerUser,
  isEtoroConnectNewConnectsEnabled,
} from "@/lib/captain/etoro-connect/etoro-connect-enabled";
import { evaluateEtoroMeProfile } from "@/lib/captain/etoro-connect/etoro-connect-scopes-shared";
import {
  decryptEtoroConnectSecret,
  encryptEtoroConnectSecret,
  isEtoroConnectEncryptedBlob,
  requireEtoroConnectEncryptionOrThrow,
} from "@/lib/captain/etoro-connect/etoro-connect-secrets";
import type {
  EtoroConnectConnectionPublic,
  EtoroConnectPreview,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";
import { rebuildAllHoldingsWithDb } from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { isEtoroImportExternalRef } from "@/lib/captain/import/parsers/etoro-parser";
import {
  accounts,
  etoroConnectCashAccounts,
  etoroConnectConnections,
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
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";

function childKindFrom(input: {
  vendorAccountId?: string | null;
  accountType?: string | null;
}): EtoroConnectConnectionPublic["childKind"] {
  const vendor = input.vendorAccountId?.trim() ?? "";
  if (vendor === ETORO_COPY_VENDOR_ID || vendor.startsWith("copy:")) {
    return "copy";
  }
  if (input.accountType === "btc_exchange") return "crypto";
  if (input.accountType === "bank_cash") return "cash";
  if (input.accountType === "bank_portfolio") return "copy";
  return "cash";
}

function mapPublic(
  row: typeof etoroConnectConnections.$inferSelect,
  childKind: EtoroConnectConnectionPublic["childKind"] = null,
): EtoroConnectConnectionPublic {
  return {
    id: row.id,
    accountId: row.accountId,
    cashShell: childKind != null,
    childKind,
    username: row.displayUsername,
    cidLast4: row.cidLast4,
    status:
      row.status === "error"
        ? "error"
        : row.status === "disconnected"
          ? "disconnected"
          : "active",
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    lastError: row.lastError,
    lastImported: row.lastImported,
    lastSkipCfd: row.lastSkipCfd,
    lastSkipCopy: row.lastSkipCopy,
    lastSkipLeverage: row.lastSkipLeverage,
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

export async function validateReadKey(input: {
  apiKey: string;
  userKey: string;
}): Promise<EtoroConnectPreview> {
  const { ensurePlatformRuntimeSettingsLoaded } = await import(
    "@/lib/ops/platform-runtime-settings"
  );
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isEtoroConnectNewConnectsEnabled()) throw new Error("CONNECT_DISABLED");
  requireEtoroConnectEncryptionOrThrow();
  const apiKey = input.apiKey.trim();
  const userKey = input.userKey.trim();
  if (!apiKey || !userKey) throw new Error("INVALID_KEY");
  const me = await fetchEtoroMe({ apiKey, userKey });
  const evaluated = evaluateEtoroMeProfile(me);
  if (!evaluated.ok) throw new Error(evaluated.code);
  return {
    username: evaluated.username,
    cidLast4: evaluated.cidLast4,
    realCidMasked: `••••${evaluated.cidLast4}`,
  };
}

export async function getEtoroConnectForAccount(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<EtoroConnectConnectionPublic | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const [row] = await db
      .select()
      .from(etoroConnectConnections)
      .where(
        and(
          eq(etoroConnectConnections.accountId, accountId),
          ledgerUserIdPredicate(
            etoroConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    if (row) return mapPublic(row, null);
    const [child] = await db
      .select({
        connectionId: etoroConnectCashAccounts.connectionId,
        vendorAccountId: etoroConnectCashAccounts.vendorAccountId,
        accountType: accounts.accountType,
      })
      .from(etoroConnectCashAccounts)
      .innerJoin(accounts, eq(accounts.id, etoroConnectCashAccounts.accountId))
      .where(
        and(
          eq(etoroConnectCashAccounts.accountId, accountId),
          ledgerUserIdPredicate(
            etoroConnectCashAccounts.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    if (!child) return null;
    const [parent] = await db
      .select()
      .from(etoroConnectConnections)
      .where(
        and(
          eq(etoroConnectConnections.id, child.connectionId),
          ledgerUserIdPredicate(
            etoroConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    return parent
      ? mapPublic(
          parent,
          childKindFrom({
            vendorAccountId: child.vendorAccountId,
            accountType: child.accountType,
          }),
        )
      : null;
  });
}

export async function listEtoroConnectForActor(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<EtoroConnectConnectionPublic[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select()
      .from(etoroConnectConnections)
      .where(
        ledgerUserIdPredicate(
          etoroConnectConnections.userId,
          scope.filterUserIds,
        ),
      );
    return rows.map((row) => mapPublic(row));
  });
}

export async function connectEtoro(
  actorUserId: string,
  input: { accountId: string; apiKey: string; userKey: string },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<EtoroConnectConnectionPublic> {
  const { ensurePlatformRuntimeSettingsLoaded } = await import(
    "@/lib/ops/platform-runtime-settings"
  );
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isEtoroConnectNewConnectsEnabled()) throw new Error("CONNECT_DISABLED");
  requireEtoroConnectEncryptionOrThrow();
  const apiKey = input.apiKey.trim();
  const userKey = input.userKey.trim();
  if (!apiKey || !userKey) throw new Error("INVALID_KEY");

  const me = await fetchEtoroMe({ apiKey, userKey });
  const evaluated = evaluateEtoroMeProfile(me);
  if (!evaluated.ok) throw new Error(evaluated.code);

  const apiKeyEncrypted = encryptEtoroConnectSecret(apiKey);
  const userKeyEncrypted = encryptEtoroConnectSecret(userKey);
  if (
    !isEtoroConnectEncryptedBlob(apiKeyEncrypted) ||
    !isEtoroConnectEncryptedBlob(userKeyEncrypted)
  ) {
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
  try {
    return await withHouseholdLedgerWrite(scope, async (db) => {
      const [existingOnAccount] = await db
        .select({ id: etoroConnectConnections.id })
        .from(etoroConnectConnections)
        .where(
          and(
            eq(etoroConnectConnections.accountId, input.accountId),
            eq(etoroConnectConnections.userId, acct.userId),
          ),
        )
        .limit(1);

      if (!existingOnAccount) {
        const [cnt] = await db
          .select({ n: count() })
          .from(etoroConnectConnections)
          .where(eq(etoroConnectConnections.userId, acct.userId));
        if ((cnt?.n ?? 0) >= etoroConnectMaxPerUser()) {
          throw new Error("MAX_CONNECTIONS");
        }
      }

      const values = {
        userId: acct.userId,
        accountId: input.accountId,
        realCid: evaluated.realCid,
        apiKeyEncrypted,
        userKeyEncrypted,
        displayUsername: evaluated.username,
        cidLast4: evaluated.cidLast4,
        status: "active" as const,
        lastError: null,
        updatedAt: now,
      };

      let row: typeof etoroConnectConnections.$inferSelect | undefined;
      if (existingOnAccount) {
        const [updated] = await db
          .update(etoroConnectConnections)
          .set(values)
          .where(eq(etoroConnectConnections.id, existingOnAccount.id))
          .returning();
        row = updated;
      } else {
        const [inserted] = await db
          .insert(etoroConnectConnections)
          .values({ ...values, createdAt: now })
          .returning();
        row = inserted;
      }
      await db
        .update(accounts)
        .set({ connectionStatus: "connected", updatedAt: now })
        .where(eq(accounts.id, input.accountId));
      if (!row) throw new Error("CONNECT_FAILED");
      logger.info("etoro_connect.connected", {
        accountId: input.accountId.slice(0, 8),
        cidLast4: evaluated.cidLast4,
      });
      return mapPublic(row);
    });
  } catch (err) {
    if (isPostgresUniqueViolation(err)) throw new Error("ALREADY_LINKED_CID");
    throw err;
  }
}

export type DisconnectEtoroResult = { wipedImports: number };

export async function disconnectEtoro(
  actorUserId: string,
  accountId: string,
  options?: { wipeImportedHistory?: boolean },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<DisconnectEtoroResult> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const target = await withHouseholdLedgerDb(scope, async (db) => {
    if (scope.filterUserIds.length === 0) return null;
    const [connection] = await db
      .select({ userId: etoroConnectConnections.userId })
      .from(etoroConnectConnections)
      .where(
        and(
          eq(etoroConnectConnections.accountId, accountId),
          ledgerUserIdPredicate(
            etoroConnectConnections.userId,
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
      .select({ id: etoroConnectConnections.id })
      .from(etoroConnectConnections)
      .where(
        and(
          eq(etoroConnectConnections.userId, userId),
          eq(etoroConnectConnections.accountId, accountId),
        ),
      )
      .limit(1);
    const childRows = connection
      ? await db
          .select({ accountId: etoroConnectCashAccounts.accountId })
          .from(etoroConnectCashAccounts)
          .where(
            and(
              eq(etoroConnectCashAccounts.connectionId, connection.id),
              eq(etoroConnectCashAccounts.userId, userId),
            ),
          )
      : [];
    const childIds = childRows.map((row) => row.accountId);

    await db
      .delete(etoroConnectConnections)
      .where(
        and(
          eq(etoroConnectConnections.userId, userId),
          eq(etoroConnectConnections.accountId, accountId),
        ),
      );

    if (options?.wipeImportedHistory) {
      const candidates = await db
        .select({
          id: transactions.id,
          externalRef: transactions.externalRef,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, accountId),
            isNotNull(transactions.externalRef),
            like(transactions.externalRef, "etoro:%"),
          ),
        );
      const ids = candidates
        .filter((r) => isEtoroImportExternalRef(r.externalRef))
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
        const childEtoro = await db
          .select({
            id: transactions.id,
            externalRef: transactions.externalRef,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              inArray(transactions.accountId, childIds),
              isNotNull(transactions.externalRef),
              like(transactions.externalRef, "etoro:%"),
            ),
          );
        const childEtoroIds = childEtoro
          .filter((r) => isEtoroImportExternalRef(r.externalRef))
          .map((r) => r.id);
        if (childEtoroIds.length > 0) {
          await db
            .delete(transactions)
            .where(
              and(
                eq(transactions.userId, userId),
                inArray(transactions.id, childEtoroIds),
              ),
            );
          wipedImports += childEtoroIds.length;
        }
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
  logger.info("etoro_connect.disconnected", {
    wipedImports,
    accountId: accountId.slice(0, 8),
  });
  return { wipedImports };
}

export async function loadEtoroConnectSecrets(
  userId: string,
  connectionId: string,
): Promise<{
  row: typeof etoroConnectConnections.$inferSelect;
  keys: { apiKey: string; userKey: string };
} | null> {
  requireEtoroConnectEncryptionOrThrow();
  const scope = await resolveHouseholdLedgerScope(userId, {
    kind: "person",
    userId,
  });
  const row = await withHouseholdLedgerDb(scope, async (db) => {
    const [found] = await db
      .select()
      .from(etoroConnectConnections)
      .where(
        and(
          eq(etoroConnectConnections.id, connectionId),
          eq(etoroConnectConnections.userId, userId),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) return null;
  return {
    row,
    keys: {
      apiKey: decryptEtoroConnectSecret(row.apiKeyEncrypted),
      userKey: decryptEtoroConnectSecret(row.userKeyEncrypted),
    },
  };
}
