import "server-only";

/**
 * Bank AIS connection rows: map, list, find, and status stamps.
 * Web Form, Zuweisen, and vendor revoke stay on the service.
 */

import { and, desc, eq, ne, or } from "drizzle-orm";
import {
  isAccountAggregationConfigured,
  isAggregationNewConnectsEnabled,
  listNewConnectAggregationAdapters,
  listSyncAggregationAdapters,
} from "@/lib/captain/account-aggregation/account-aggregation";
import {
  isAggregationPhase1Provider,
  refineAggregationAccountKind,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { normalizeBanksapiProductCode } from "@/lib/captain/account-aggregation/banksapi-map-shared";
import { finapiAccessHostIsSandbox } from "@/lib/captain/account-aggregation/finapi-env-shared";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import {
  sanitizeInstitutionLogoUrl,
  usableAisOwnerLabel,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  type BankAisConnectionRow,
  type BankAisConnectionStatus,
  type BankAisPlatformStatus,
  type BankAisRemoteKind,
  bankAisIsInternalLastError,
  bankAisRemotesGluedOntoCashHost,
  bankAisSkippedProductNeedsMap,
  isBankAisConnectionStatus,
  isBankAisPublicVendorSessionId,
  parseBankAisProvider,
  parseBankAisRemoteKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { isBankAisConnectionId } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import {
  attachUserBookHouseholdIds,
  encryptHouseholdBookField,
  getBookHouseholdIdForUser,
  isBookFieldCiphertext,
  revealRowsBookHolderName,
} from "@/lib/captain/crypto/household-envelope";
import { withOwnerDb, withServiceDbTransaction } from "@/lib/db";
import { bankAisConnections } from "@/lib/db/domain-schema";
import { isSovereign } from "@/lib/deployment/mode";
import { hasFeatureAccess } from "@/lib/entitlements/catalog-shared";
import { assertPrimaryHouseholdFeature } from "@/lib/entitlements/enforce";
import {
  getHouseholdForDataScope,
  getPrimaryHouseholdForUser,
} from "@/lib/entitlements/household";
import { getEntitlementsForHousehold } from "@/lib/entitlements/resolve";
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
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export function mapConnection(row: {
  id: string;
  accountId: string | null;
  provider: string;
  institutionId: string;
  institutionName: string | null;
  institutionLogoUrl?: string | null;
  requisitionId: string;
  vendorConnectionId?: string | null;
  providerAccountId: string | null;
  ibanMasked: string | null;
  remoteKind?: string | null;
  remoteProductCode?: string | null;
  remoteDisplayName?: string | null;
  remoteHolderName?: string | null;
  status: string;
  accessExpiresAt: Date | null;
  lastSyncedAt: Date | null;
  vendorCacheReadyAt?: Date | null;
  vendorUpdateTaskId?: string | null;
  lastError: string | null;
  disconnectScheduledAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): BankAisConnectionRow {
  const status: BankAisConnectionStatus = isBankAisConnectionStatus(row.status)
    ? row.status
    : "error";
  return {
    id: row.id,
    accountId: row.accountId,
    provider: parseBankAisProvider(row.provider),
    institutionId: row.institutionId,
    institutionName: row.institutionName,
    institutionLogoUrl: sanitizeInstitutionLogoUrl(row.institutionLogoUrl),
    requisitionId: row.requisitionId,
    vendorConnectionId: row.vendorConnectionId ?? null,
    providerAccountId: row.providerAccountId,
    ibanMasked: row.ibanMasked,
    remoteKind: parseBankAisRemoteKind(row.remoteKind),
    remoteProductCode: normalizeBanksapiProductCode(row.remoteProductCode),
    remoteDisplayName: row.remoteDisplayName?.trim() || null,
    remoteHolderName: usableAisOwnerLabel(row.remoteHolderName),
    status,
    accessExpiresAt: row.accessExpiresAt?.toISOString() ?? null,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    vendorCacheReadyAt: row.vendorCacheReadyAt?.toISOString() ?? null,
    vendorUpdateTaskId: row.vendorUpdateTaskId?.trim() || null,
    lastError: bankAisIsInternalLastError(row.lastError) ? null : row.lastError,
    disconnectScheduledAt: row.disconnectScheduledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

type StoredBankAisConnectionRow = Parameters<typeof mapConnection>[0] & {
  userId: string;
};

export async function revealConnectionHolderNames<
  T extends { userId: string; remoteHolderName?: string | null },
>(rows: T[], householdId?: string | null): Promise<T[]> {
  if (rows.length === 0) return rows;
  const withHousehold =
    householdId != null && householdId !== ""
      ? rows.map((row) => ({ ...row, householdId }))
      : await attachUserBookHouseholdIds(rows);
  return revealRowsBookHolderName(withHousehold);
}

export async function mapStoredBankAisConnection(
  row: StoredBankAisConnectionRow,
  householdId?: string | null,
): Promise<BankAisConnectionRow> {
  const [revealed] = await revealConnectionHolderNames([row], householdId);
  return mapConnection(revealed);
}

export async function sealAisHolderName(
  userId: string,
  raw: string | null | undefined,
): Promise<string | null> {
  if (raw === "") return "";
  if (isBookFieldCiphertext(raw)) return raw ?? null;
  const label = usableAisOwnerLabel(raw);
  if (!label) return null;
  const householdId = await getBookHouseholdIdForUser(userId);
  if (!householdId) return label;
  return (await encryptHouseholdBookField(householdId, label)) ?? label;
}

export type BankAisConnectionRecord = BankAisConnectionRow & {
  userId: string;
};

export function assertCanWriteLedgerRow(
  scope: HouseholdLedgerScope,
  rowUserId: string,
): void {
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

export async function loadScopedBankAisConnection(
  scope: HouseholdLedgerScope,
  connectionId: string,
): Promise<BankAisConnectionRecord | null> {
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const [row] = await db
      .select()
      .from(bankAisConnections)
      .where(
        and(
          eq(bankAisConnections.id, connectionId),
          ledgerUserIdPredicate(bankAisConnections.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!row) return null;
    return {
      ...(await mapStoredBankAisConnection(row, scope.householdId)),
      userId: row.userId,
    };
  });
}

export async function userHasBankOpenBanking(userId: string): Promise<boolean> {
  if (isSovereign()) return true;
  try {
    // Live household read — not the 60s entitlements cache — so Solo trial
    // keeps bank connect until expire, then Free locks it.
    const household =
      (await getHouseholdForDataScope(userId)) ??
      (await getPrimaryHouseholdForUser(userId));
    if (!household) return false;
    const snap = await getEntitlementsForHousehold(household.id, userId);
    return hasFeatureAccess(snap, "bank_open_banking");
  } catch {
    return false;
  }
}

export async function assertBankOpenBanking(userId: string): Promise<void> {
  await assertPrimaryHouseholdFeature(userId, "bank_open_banking");
}

function bankAisPlatformStatusSnapshot(
  entitled: boolean,
  connections: BankAisConnectionRow[],
): BankAisPlatformStatus {
  return {
    configured: isAccountAggregationConfigured(),
    connectsEnabled: isAggregationNewConnectsEnabled(),
    connectProviders: listNewConnectAggregationAdapters()
      .map((adapter) => adapter.provider)
      .filter(isAggregationPhase1Provider),
    syncProviders: listSyncAggregationAdapters()
      .map((adapter) => adapter.provider)
      .filter(isAggregationPhase1Provider),
    entitled,
    connections,
    sandboxAvailable: false,
    accessSandbox: finapiAccessHostIsSandbox(),
  };
}

export async function getBankAisPlatformStatus(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BankAisPlatformStatus> {
  await ensurePlatformRuntimeSettingsLoaded();
  const entitled = await userHasBankOpenBanking(userId);
  // Existing logins still list when Free / paused / local adapter off —
  // Integrationen removes the whole bank login (Holen stays on the accounts).
  const connections = await listBankAisConnections(userId, personFilter);
  return bankAisPlatformStatusSnapshot(entitled, connections);
}

/** Pages / status GET — never empty the login list because listing threw. */
export async function loadBankAisPlatformStatus(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BankAisPlatformStatus> {
  try {
    return await getBankAisPlatformStatus(userId, personFilter);
  } catch {
    const entitled = await userHasBankOpenBanking(userId).catch(() => false);
    const connections = await listBankAisConnections(
      userId,
      personFilter,
    ).catch(() => []);
    try {
      await ensurePlatformRuntimeSettingsLoaded();
    } catch {
      // Cold policy cache — snapshot still reads env defaults.
    }
    return bankAisPlatformStatusSnapshot(entitled, connections);
  }
}

type BankAisOwnerLookup = {
  userId: string;
  connectionId: string;
  status: string;
  requisitionId: string;
  vendorConnectionId: string | null;
};

/** Owner lookup for aggregator server callbacks (no captain session). */
export async function findBankAisConnectionByVendorSession(
  vendorSessionId: string,
): Promise<BankAisOwnerLookup | null> {
  if (!isBankAisPublicVendorSessionId(vendorSessionId)) return null;
  const sessionId = vendorSessionId.trim();
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        userId: bankAisConnections.userId,
        connectionId: bankAisConnections.id,
        status: bankAisConnections.status,
        requisitionId: bankAisConnections.requisitionId,
        vendorConnectionId: bankAisConnections.vendorConnectionId,
      })
      .from(bankAisConnections)
      .where(eq(bankAisConnections.requisitionId, sessionId))
      .limit(1);
    return row ?? null;
  });
}

export async function findBankAisConnectionById(
  connectionId: string,
): Promise<BankAisOwnerLookup | null> {
  if (!isBankAisConnectionId(connectionId)) return null;
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        userId: bankAisConnections.userId,
        connectionId: bankAisConnections.id,
        status: bankAisConnections.status,
        requisitionId: bankAisConnections.requisitionId,
        vendorConnectionId: bankAisConnections.vendorConnectionId,
      })
      .from(bankAisConnections)
      .where(eq(bankAisConnections.id, connectionId))
      .limit(1);
    return row ?? null;
  });
}

export async function findBankAisConnectionForVendorCallback(input: {
  connectionId?: string | null;
  vendorSessionId?: string | null;
}): Promise<BankAisOwnerLookup | null> {
  if (input.connectionId) {
    const byId = await findBankAisConnectionById(input.connectionId);
    if (byId) return byId;
  }
  if (input.vendorSessionId) {
    return findBankAisConnectionByVendorSession(input.vendorSessionId);
  }
  return null;
}

async function presentBankAisConnectionList(
  listed: Array<typeof bankAisConnections.$inferSelect>,
  householdId: string | null,
): Promise<BankAisConnectionRow[]> {
  const dirtyIds = new Set(
    listed
      .filter((row) => bankAisIsInternalLastError(row.lastError))
      .map((row) => row.id),
  );
  const revealed = await revealConnectionHolderNames(listed, householdId);
  const mapped = revealed.map((row) =>
    mapConnection(dirtyIds.has(row.id) ? { ...row, lastError: null } : row),
  );
  const gluedIds = new Set(bankAisRemotesGluedOntoCashHost(mapped));
  const reopenSkipIds = new Set(
    mapped
      .filter((row) => bankAisSkippedProductNeedsMap(row))
      .map((row) => row.id),
  );
  return mapped.map((row) => {
    if (!gluedIds.has(row.id) && !reopenSkipIds.has(row.id)) return row;
    return {
      ...row,
      ...(gluedIds.has(row.id) ? { accountId: null } : {}),
      ...(reopenSkipIds.has(row.id) ? { lastError: null } : {}),
      remoteKind: refineAggregationAccountKind(
        row.remoteKind,
        row.remoteDisplayName,
      ),
    };
  });
}

export async function listBankAisConnections(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BankAisConnectionRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, async (db) => {
    const listed = await db
      .select()
      .from(bankAisConnections)
      .where(
        ledgerUserIdPredicate(bankAisConnections.userId, scope.filterUserIds),
      )
      .orderBy(desc(bankAisConnections.createdAt));
    return presentBankAisConnectionList(listed, scope.householdId);
  });
}

export async function updateConnection(
  userId: string,
  connectionId: string,
  patch: {
    status?: BankAisConnectionStatus;
    providerAccountId?: string | null;
    ibanMasked?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    remoteProductCode?: string | null;
    remoteDisplayName?: string | null;
    remoteHolderName?: string | null;
    accountId?: string | null;
    lastError?: string | null;
    lastSyncedAt?: Date | null;
    vendorCacheReadyAt?: Date | null;
    vendorUpdateTaskId?: string | null;
    accessExpiresAt?: Date | null;
    requisitionId?: string;
    vendorConnectionId?: string;
    institutionId?: string;
    institutionName?: string | null;
    institutionLogoUrl?: string | null;
    disconnectScheduledAt?: Date | null;
  },
): Promise<BankAisConnectionRow> {
  const remoteHolderName =
    patch.remoteHolderName === undefined
      ? undefined
      : await sealAisHolderName(userId, patch.remoteHolderName);
  return withServiceDbTransaction(async (db) => {
    const [row] = await db
      .update(bankAisConnections)
      .set({
        ...(patch.status != null ? { status: patch.status } : {}),
        ...(patch.providerAccountId !== undefined
          ? { providerAccountId: patch.providerAccountId }
          : {}),
        ...(patch.ibanMasked !== undefined
          ? { ibanMasked: patch.ibanMasked }
          : {}),
        ...(patch.remoteKind !== undefined
          ? { remoteKind: patch.remoteKind }
          : {}),
        ...(patch.remoteProductCode !== undefined
          ? { remoteProductCode: patch.remoteProductCode }
          : {}),
        ...(patch.remoteDisplayName !== undefined
          ? { remoteDisplayName: patch.remoteDisplayName }
          : {}),
        ...(remoteHolderName !== undefined ? { remoteHolderName } : {}),
        ...(patch.accountId !== undefined
          ? { accountId: patch.accountId }
          : {}),
        ...(patch.lastError !== undefined
          ? { lastError: patch.lastError }
          : {}),
        ...(patch.lastSyncedAt !== undefined
          ? { lastSyncedAt: patch.lastSyncedAt }
          : {}),
        ...(patch.vendorCacheReadyAt !== undefined
          ? { vendorCacheReadyAt: patch.vendorCacheReadyAt }
          : {}),
        ...(patch.vendorUpdateTaskId !== undefined
          ? { vendorUpdateTaskId: patch.vendorUpdateTaskId }
          : {}),
        ...(patch.accessExpiresAt !== undefined
          ? { accessExpiresAt: patch.accessExpiresAt }
          : {}),
        ...(patch.requisitionId !== undefined
          ? { requisitionId: patch.requisitionId }
          : {}),
        ...(patch.vendorConnectionId !== undefined
          ? { vendorConnectionId: patch.vendorConnectionId }
          : {}),
        ...(patch.institutionId !== undefined
          ? { institutionId: patch.institutionId }
          : {}),
        ...(patch.institutionName !== undefined
          ? { institutionName: patch.institutionName }
          : {}),
        ...(patch.institutionLogoUrl !== undefined
          ? { institutionLogoUrl: patch.institutionLogoUrl }
          : {}),
        ...(patch.disconnectScheduledAt !== undefined
          ? { disconnectScheduledAt: patch.disconnectScheduledAt }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(bankAisConnections.id, connectionId),
          eq(bankAisConnections.userId, userId),
        ),
      )
      .returning();
    if (!row) throw new Error("CONNECTION_UPDATE_FAILED");
    return mapStoredBankAisConnection(row);
  });
}

/** Mark every live row on this login so the next Holen reads the cache. */
export async function stampBankAisVendorCacheReady(
  userId: string,
  vendorRef: string,
): Promise<void> {
  const ref = vendorRef.trim();
  if (!ref) return;
  const now = new Date();
  await withServiceDbTransaction(async (db) => {
    await db
      .update(bankAisConnections)
      .set({ vendorCacheReadyAt: now, updatedAt: now })
      .where(
        and(
          eq(bankAisConnections.userId, userId),
          ne(bankAisConnections.status, "revoked"),
          or(
            eq(bankAisConnections.vendorConnectionId, ref),
            eq(bankAisConnections.requisitionId, ref),
          ),
        ),
      );
  });
}

/** Remember or clear the open finAPI update task for this login. */
export async function setBankAisVendorUpdateTask(
  userId: string,
  vendorRef: string,
  taskId: string | null,
): Promise<void> {
  const ref = vendorRef.trim();
  if (!ref) return;
  const now = new Date();
  await withServiceDbTransaction(async (db) => {
    await db
      .update(bankAisConnections)
      .set({
        vendorUpdateTaskId: taskId?.trim() || null,
        updatedAt: now,
      })
      .where(
        and(
          eq(bankAisConnections.userId, userId),
          ne(bankAisConnections.status, "revoked"),
          or(
            eq(bankAisConnections.vendorConnectionId, ref),
            eq(bankAisConnections.requisitionId, ref),
          ),
        ),
      );
  });
}

/** Recompute hub connection_status from remaining live sources. */
export async function setCaptainAccountAisStatus(
  userId: string,
  captainAccountId: string | null | undefined,
): Promise<void> {
  if (!captainAccountId) return;
  await withServiceDbTransaction(async (db) => {
    await syncAccountConnectionStatusFromLiveSources(
      db,
      userId,
      captainAccountId,
    );
  });
}
