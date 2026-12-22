import "server-only";

import { and, count, eq, inArray, isNotNull, like } from "drizzle-orm";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import {
  completeWealthApiWebForm,
  createWealthApiTppWebForm,
  fetchWealthapiAccessToken,
  getWealthApiTppWebForm,
  importWealthApiRemoteDepot,
  listWealthApiAccounts,
  listWealthApiBanks,
  signupWealthapiUser,
  type WealthapiVendorAccount,
} from "@/lib/captain/wealthapi-connect/wealthapi-client";
import {
  isWealthapiConnectNewConnectsEnabled,
  wealthapiConnectMaxPerUser,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-enabled";
import { isWealthapiImportExternalRef } from "@/lib/captain/wealthapi-connect/wealthapi-connect-ingest-shared";
import {
  decryptWealthapiConnectSecret,
  encryptWealthapiConnectSecret,
  isWealthapiConnectEncryptedBlob,
  requireWealthapiConnectEncryptionOrThrow,
  wealthapiDerivedUserPassword,
  wealthapiVendorEmail,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-secrets";
import {
  type WealthapiAssignRemote,
  type WealthapiConnectConnectionPublic,
  type WealthapiPickerInstitution,
  wealthapiPickerInstitution,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import {
  accounts,
  transactions,
  wealthapiConnectCashAccounts,
  wealthapiConnectConnections,
} from "@/lib/db/domain-schema";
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

function mapPublic(
  row: typeof wealthapiConnectConnections.$inferSelect,
  cashShell = false,
): WealthapiConnectConnectionPublic {
  return {
    id: row.id,
    accountId: row.accountId,
    cashShell,
    brandLabel: row.brandLabel,
    bankSlug: row.bankSlug,
    status:
      row.status === "error"
        ? "error"
        : row.status === "disconnected"
          ? "disconnected"
          : row.status === "pending"
            ? "pending"
            : "active",
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    lastError: row.lastError,
    lastImported: row.lastImported,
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

function appOrigin(): string {
  return (
    process.env.NEXTAUTH_URL ??
    process.env.AUTH_URL ??
    "http://localhost:3003"
  ).replace(/\/$/, "");
}

async function requireEnabled(): Promise<void> {
  const { ensurePlatformRuntimeSettingsLoaded } = await import(
    "@/lib/ops/platform-runtime-settings"
  );
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isWealthapiConnectNewConnectsEnabled())
    throw new Error("CONNECT_DISABLED");
  requireWealthapiConnectEncryptionOrThrow();
}

export async function loadWealthapiAccessToken(
  userId: string,
  refreshEncrypted: string,
): Promise<{ accessToken: string; refreshEncrypted: string }> {
  const refresh = decryptWealthapiConnectSecret(refreshEncrypted);
  try {
    const token = await fetchWealthapiAccessToken({
      grantType: "refresh_token",
      refreshToken: refresh,
    });
    const next = token.refreshToken
      ? encryptWealthapiConnectSecret(token.refreshToken)
      : refreshEncrypted;
    return { accessToken: token.accessToken, refreshEncrypted: next };
  } catch {
    const password = wealthapiDerivedUserPassword(userId);
    const email = wealthapiVendorEmail(userId);
    const token = await fetchWealthapiAccessToken({
      grantType: "password",
      username: email,
      password,
    });
    if (!token.refreshToken) throw new Error("WEALTHAPI_OAUTH_EMPTY");
    return {
      accessToken: token.accessToken,
      refreshEncrypted: encryptWealthapiConnectSecret(token.refreshToken),
    };
  }
}

async function ensureVendorUser(westaraUserId: string): Promise<{
  vendorUserId: string;
  accessToken: string;
  refreshEncrypted: string;
}> {
  const existing = await (async () => {
    const scope = await resolveHouseholdLedgerScope(westaraUserId, {
      kind: "me",
    });
    return withHouseholdLedgerDb(scope, async (db) => {
      const [row] = await db
        .select({
          vendorUserId: wealthapiConnectConnections.vendorUserId,
          refreshEncrypted: wealthapiConnectConnections.refreshEncrypted,
        })
        .from(wealthapiConnectConnections)
        .where(eq(wealthapiConnectConnections.userId, westaraUserId))
        .limit(1);
      return row ?? null;
    });
  })();
  if (existing) {
    const tokens = await loadWealthapiAccessToken(
      westaraUserId,
      existing.refreshEncrypted,
    );
    return {
      vendorUserId: existing.vendorUserId,
      accessToken: tokens.accessToken,
      refreshEncrypted: tokens.refreshEncrypted,
    };
  }
  const email = wealthapiVendorEmail(westaraUserId);
  const password = wealthapiDerivedUserPassword(westaraUserId);
  const { parseWealthapiEnv } = await import(
    "@/lib/captain/wealthapi-connect/wealthapi-connect-env-shared"
  );
  const env = parseWealthapiEnv({
    clientId: process.env.WEALTHAPI_CLIENT_ID,
    clientSecret: process.env.WEALTHAPI_CLIENT_SECRET,
    apiBase: process.env.WEALTHAPI_API_BASE,
    mandatorPublicId: process.env.WEALTHAPI_MANDATOR_PUBLIC_ID,
  });
  if (!env?.mandatorPublicId) throw new Error("WEALTHAPI_NOT_CONFIGURED");
  let vendorUserId: string;
  try {
    const created = await signupWealthapiUser({
      email,
      password,
      mandatorPublicId: env.mandatorPublicId,
    });
    vendorUserId = created.id;
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status !== 409 && status !== 400) throw err;
    vendorUserId = westaraUserId;
  }
  const token = await fetchWealthapiAccessToken({
    grantType: "password",
    username: email,
    password,
  });
  if (!token.refreshToken) throw new Error("WEALTHAPI_OAUTH_EMPTY");
  const refreshEncrypted = encryptWealthapiConnectSecret(token.refreshToken);
  if (!isWealthapiConnectEncryptedBlob(refreshEncrypted)) {
    throw new Error("ENCRYPT_FAILED");
  }
  return {
    vendorUserId,
    accessToken: token.accessToken,
    refreshEncrypted,
  };
}

export async function listWealthapiPickerInstitutions(): Promise<
  WealthapiPickerInstitution[]
> {
  await requireEnabled();
  const token = await fetchWealthapiAccessToken({
    grantType: "client_credentials",
  });
  const seen = new Map<string, WealthapiPickerInstitution>();
  for (const search of ["*", "Trade", "Scalable", "Republic"]) {
    const banks = await listWealthApiBanks({
      accessToken: token.accessToken,
      search,
    });
    for (const bank of banks) {
      if (!seen.has(bank.slug)) {
        seen.set(
          bank.slug,
          wealthapiPickerInstitution({
            slug: bank.slug,
            name: bank.name,
            logo: bank.iconUrl,
          }),
        );
      }
    }
    if (seen.size > 0 && search === "*") break;
  }
  return [...seen.values()];
}

export async function getWealthapiConnectForAccount(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<WealthapiConnectConnectionPublic | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const [row] = await db
      .select()
      .from(wealthapiConnectConnections)
      .where(
        and(
          eq(wealthapiConnectConnections.accountId, accountId),
          ledgerUserIdPredicate(
            wealthapiConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    if (row) return mapPublic(row, false);
    const [child] = await db
      .select({ connectionId: wealthapiConnectCashAccounts.connectionId })
      .from(wealthapiConnectCashAccounts)
      .where(
        and(
          eq(wealthapiConnectCashAccounts.accountId, accountId),
          ledgerUserIdPredicate(
            wealthapiConnectCashAccounts.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    if (!child) return null;
    const [parent] = await db
      .select()
      .from(wealthapiConnectConnections)
      .where(eq(wealthapiConnectConnections.id, child.connectionId))
      .limit(1);
    return parent ? mapPublic(parent, true) : null;
  });
}

export async function listWealthapiConnectForActor(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<WealthapiConnectConnectionPublic[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select()
      .from(wealthapiConnectConnections)
      .where(
        ledgerUserIdPredicate(
          wealthapiConnectConnections.userId,
          scope.filterUserIds,
        ),
      );
    return rows.map((row) => mapPublic(row));
  });
}

export async function startWealthapiSession(
  actorUserId: string,
  input: { accountId: string; bankSlug: string; returnTo?: string },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ connectionId: string; link: string; brandLabel: string }> {
  await requireEnabled();
  const slug = input.bankSlug.trim();
  if (!slug) throw new Error("WEALTHAPI_BANK_SLUG_REQUIRED");
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const acct = await withHouseholdLedgerDb(scope, async (db) => {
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
  if (acct.accountType !== "bank_portfolio")
    throw new Error("ACCOUNT_NOT_DEPOT");

  const vendor = await ensureVendorUser(acct.userId);
  const banks = await listWealthApiBanks({
    accessToken: vendor.accessToken,
    search: slug,
  });
  const bank =
    banks.find((row) => row.slug === slug) ??
    banks.find((row) => row.slug.toLowerCase() === slug.toLowerCase());
  const brandLabel = bank?.name?.trim() || slug;
  const now = new Date();

  const connectionId = await withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select({ id: wealthapiConnectConnections.id })
      .from(wealthapiConnectConnections)
      .where(
        and(
          eq(wealthapiConnectConnections.accountId, input.accountId),
          eq(wealthapiConnectConnections.userId, acct.userId),
        ),
      )
      .limit(1);
    if (!existing) {
      const [cnt] = await db
        .select({ n: count() })
        .from(wealthapiConnectConnections)
        .where(eq(wealthapiConnectConnections.userId, acct.userId));
      if ((cnt?.n ?? 0) >= wealthapiConnectMaxPerUser()) {
        throw new Error("MAX_CONNECTIONS");
      }
    }
    const values = {
      userId: acct.userId,
      accountId: input.accountId,
      vendorUserId: vendor.vendorUserId,
      refreshEncrypted: vendor.refreshEncrypted,
      bankSlug: slug,
      brandLabel,
      status: "pending" as const,
      lastError: null,
      pendingWebformId: null as string | null,
      updatedAt: now,
    };
    if (existing) {
      await db
        .update(wealthapiConnectConnections)
        .set(values)
        .where(eq(wealthapiConnectConnections.id, existing.id));
      return existing.id;
    }
    const [inserted] = await db
      .insert(wealthapiConnectConnections)
      .values({ ...values, createdAt: now })
      .returning({ id: wealthapiConnectConnections.id });
    if (!inserted) throw new Error("CONNECT_FAILED");
    return inserted.id;
  });

  const redirectUrl = `${appOrigin()}/api/wealthapi-connect/callback?ref=wa.${connectionId}`;
  const webform = await createWealthApiTppWebForm({
    accessToken: vendor.accessToken,
    bankSlug: slug,
    redirectUrl,
    operation: "CREATE",
  });
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(wealthapiConnectConnections)
      .set({
        pendingWebformId: webform.id,
        refreshEncrypted: vendor.refreshEncrypted,
        updatedAt: new Date(),
      })
      .where(eq(wealthapiConnectConnections.id, connectionId));
  });
  logger.info("wealthapi_connect.session", {
    connectionId: connectionId.slice(0, 8),
    slug,
  });
  return { connectionId, link: webform.startWebFormFlowUrl, brandLabel };
}

export async function completeWealthapiCallback(
  connectionId: string,
  actorUserId: string,
): Promise<{ connectionId: string; accountId: string; ownerUserId: string }> {
  const { withServiceDb } = await import("@/lib/db");
  const row = await withServiceDb(async (db) => {
    const [found] = await db
      .select()
      .from(wealthapiConnectConnections)
      .where(eq(wealthapiConnectConnections.id, connectionId))
      .limit(1);
    return found ?? null;
  });
  if (!row || row.userId !== actorUserId) {
    throw new Error("CONNECTION_NOT_FOUND");
  }
  if (!row.pendingWebformId) throw new Error("CONNECTION_NOT_FOUND");
  const tokens = await loadWealthapiAccessToken(
    row.userId,
    row.refreshEncrypted,
  );
  const form = await getWealthApiTppWebForm({
    accessToken: tokens.accessToken,
    webformId: row.pendingWebformId,
  });
  if (form.status === "IMPORT_FAILED") throw new Error("WEALTHAPI_HTTP_502");
  let bankConnectionId = form.bankConnectionId
    ? String(form.bankConnectionId)
    : null;
  if (!bankConnectionId) {
    const completed = await completeWealthApiWebForm({
      accessToken: tokens.accessToken,
      webformId: row.pendingWebformId,
    });
    bankConnectionId = completed.bankConnectionId;
  }
  await withServiceDb(async (db) => {
    await db
      .update(wealthapiConnectConnections)
      .set({
        vendorBankConnectionId: bankConnectionId,
        refreshEncrypted: tokens.refreshEncrypted,
        status: "pending",
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(wealthapiConnectConnections.id, connectionId));
  });
  return {
    connectionId: row.id,
    accountId: row.accountId,
    ownerUserId: row.userId,
  };
}

export async function listWealthapiAssignRemotes(
  actorUserId: string,
  connectionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  connection: WealthapiConnectConnectionPublic;
  remotes: WealthapiAssignRemote[];
}> {
  await requireEnabled();
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const row = await withHouseholdLedgerDb(scope, async (db) => {
    const [found] = await db
      .select()
      .from(wealthapiConnectConnections)
      .where(
        and(
          eq(wealthapiConnectConnections.id, connectionId),
          ledgerUserIdPredicate(
            wealthapiConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) throw new Error("CONNECTION_NOT_FOUND");
  const tokens = await loadWealthapiAccessToken(
    row.userId,
    row.refreshEncrypted,
  );
  let accountsList: WealthapiVendorAccount[] = [];
  if (row.vendorBankConnectionId) {
    accountsList = await listWealthApiAccounts({
      accessToken: tokens.accessToken,
      bankConnectionId: row.vendorBankConnectionId,
    });
    for (const acct of accountsList.filter((a) => a.type === "01_depot")) {
      try {
        await importWealthApiRemoteDepot({
          accessToken: tokens.accessToken,
          remoteDepotId: acct.id,
        });
      } catch {
        /* depot may already be imported */
      }
    }
  }
  const remotes: WealthapiAssignRemote[] = accountsList.map((acct) => ({
    id: acct.id,
    type:
      acct.type === "01_depot"
        ? "depot"
        : acct.type === "02_cash"
          ? "cash"
          : "other",
    name: acct.name,
    currency: acct.currency,
  }));
  return { connection: mapPublic(row), remotes };
}

export async function assignWealthapiRemotes(
  actorUserId: string,
  input: { connectionId: string; depotVendorAccountId: string },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<WealthapiConnectConnectionPublic> {
  await requireEnabled();
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const row = await withHouseholdLedgerDb(scope, async (db) => {
    const [found] = await db
      .select()
      .from(wealthapiConnectConnections)
      .where(
        and(
          eq(wealthapiConnectConnections.id, input.connectionId),
          ledgerUserIdPredicate(
            wealthapiConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) throw new Error("CONNECTION_NOT_FOUND");
  assertRowWrite(scope, row.userId);
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(wealthapiConnectConnections)
      .set({
        status: "active",
        pendingWebformId: null,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(wealthapiConnectConnections.id, row.id));
    await db
      .update(accounts)
      .set({
        connectionStatus: "connected",
        institutionName: row.brandLabel,
        updatedAt: new Date(),
      })
      .where(eq(accounts.id, row.accountId));
  });
  logger.info("wealthapi_connect.assigned", {
    connectionId: row.id.slice(0, 8),
  });
  return mapPublic({ ...row, status: "active", pendingWebformId: null });
}

export type DisconnectWealthapiResult = { wipedImports: number };

export async function disconnectWealthapi(
  actorUserId: string,
  accountId: string,
  options?: { wipeImportedHistory?: boolean },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<DisconnectWealthapiResult> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const target = await withHouseholdLedgerDb(scope, async (db) => {
    const [connection] = await db
      .select()
      .from(wealthapiConnectConnections)
      .where(
        and(
          eq(wealthapiConnectConnections.accountId, accountId),
          ledgerUserIdPredicate(
            wealthapiConnectConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    return connection ?? null;
  });
  if (!target) throw new Error("CONNECTION_NOT_FOUND");
  assertRowWrite(scope, target.userId);
  let wipedImports = 0;
  await withHouseholdLedgerWrite(scope, async (db) => {
    const cash = await db
      .select({ accountId: wealthapiConnectCashAccounts.accountId })
      .from(wealthapiConnectCashAccounts)
      .where(eq(wealthapiConnectCashAccounts.connectionId, target.id));
    const hostIds = [target.accountId, ...cash.map((c) => c.accountId)];
    if (options?.wipeImportedHistory) {
      const candidates = await db
        .select({
          id: transactions.id,
          externalRef: transactions.externalRef,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, target.userId),
            inArray(transactions.accountId, hostIds),
            isNotNull(transactions.externalRef),
            like(transactions.externalRef, "wealthapi:%"),
          ),
        );
      const ids = candidates
        .filter((r) =>
          isWealthapiImportExternalRef(String(r.externalRef ?? "")),
        )
        .map((r) => r.id);
      if (ids.length > 0) {
        await db
          .delete(transactions)
          .where(
            and(
              eq(transactions.userId, target.userId),
              inArray(transactions.id, ids),
            ),
          );
        wipedImports = ids.length;
      }
    }
    await db
      .delete(wealthapiConnectConnections)
      .where(eq(wealthapiConnectConnections.id, target.id));
    for (const id of hostIds) {
      await syncAccountConnectionStatusFromLiveSources(db, target.userId, id);
    }
  });
  return { wipedImports };
}
