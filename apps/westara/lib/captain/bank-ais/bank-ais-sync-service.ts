import "server-only";

/**
 * Bank AIS sync + cron enumeration.
 * Cash remotes → Istwerte. Depot remotes → Logbook only.
 */

import { and, eq } from "drizzle-orm";
import {
  assertAggregationSync,
  requireAccountAggregationAdapter,
} from "@/lib/captain/account-aggregation/account-aggregation";
import type {
  AccountAggregationAdapter,
  AggregationActor,
  AggregationRemoteRefresh,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { loanRestschuldFromBankSaldo } from "@/lib/captain/accounts/loan-list-shared";
import { normalizeAisIban } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import { applyHolenCashSnapshot } from "@/lib/captain/bank-ais/bank-ais-cash-snapshot";
import { completeBankAisRequisition } from "@/lib/captain/bank-ais/bank-ais-complete";
import {
  assertBankOpenBanking,
  mapStoredBankAisConnection,
  setBankAisVendorUpdateTask,
  setCaptainAccountAisStatus,
  updateConnection,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";
import {
  type BankAisDepotTapeNoteKind,
  bankAisDepotHolenLastError,
  bankAisDepotHolenTapeKind,
  parseBankAisDepotTapeLastError,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import { persistBankAisDepotToLogbook } from "@/lib/captain/bank-ais/bank-ais-depot-sync";
import {
  aisCashEarlierLookbackDays,
  aisEarlierBookingsFound,
  aisHolenCashFetchPlan,
  aisHolenPullVendorData,
  aisHolenShouldRetrySilentRefresh,
  aisHolenShouldSkipSilentRefresh,
  aisHolenShouldSkipVendorReadyWait,
  aisHolenShouldStampLastSyncedAt,
  aisHolenVendorRefreshForStamp,
} from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import {
  aisRowsToIntegrityTxs,
  extractRemoteBalances,
  normalizeRemoteAggregationTransactions,
} from "@/lib/captain/bank-ais/bank-ais-normalize-shared";
import {
  backfillCaptainAccountFromAisConnection,
  backfillMissingAisRemoteIdentity,
  backfillMissingInstitutionLogos,
  healBankAisConnectionList,
  waitForAisVendorReady,
} from "@/lib/captain/bank-ais/bank-ais-service";
import {
  BANK_AIS_HOST_MISMATCH,
  type BankAisConnectionRow,
  bankAisAccountHashKey,
  bankAisCashHolenLastError,
  bankAisHostBlocksActualsSync,
  bankAisIbanLast4,
  bankAisIsInternalLastError,
  bankAisIsSignInMarker,
  bankAisLastErrorKeepingScopeAbsent,
  bankAisLastErrorWithSignIn,
  bankAisMayIbanAutoMatch,
  bankAisNormalizeCurrency,
  bankAisPersistableLastError,
  bankAisRemoteFeedsLogbook,
  bankAisSyncDestinationForRemote,
  bankAisVendorRef,
  isBankAisAccessExpired,
  parseBankAisRemoteKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  type BankAisCategorizeSource,
  categorizeNewAisBookings,
} from "@/lib/captain/bank-ais/bank-ais-sync-categorize";
import {
  accountHasAisBookings,
  findAisBookingsOnIbanSibling,
} from "@/lib/captain/bank-ais/bank-ais-sync-lookup";
import { resolveBudgetImportRunLabel } from "@/lib/captain/budget/budget-import-label-shared";
import { ensureStarterBudgetRules } from "@/lib/captain/budget/budget-rules-starter";
import { computeStatementIntegrity } from "@/lib/captain/budget/budget-statement-integrity-shared";
import type { AccountStatementRow } from "@/lib/captain/budget/budget-statement-shared";
import { createBudgetTransactionsBulk } from "@/lib/captain/budget/budget-transactions";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import { withServiceDb } from "@/lib/db";
import { accounts, bankAisConnections } from "@/lib/db/domain-schema";
import { demoOwnerSkipsVendor } from "@/lib/demo/demo-vendor-guard";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
  householdPersonWriteFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";
import type { BudgetTransactionCreateInput } from "@/lib/validations";

export type { BankAisCategorizeSource };

export type BankAisSyncResult = {
  connectionId: string;
  created: number;
  skipped: number;
  createdIds: string[];
  statement: AccountStatementRow | null;
  integrityStatus: "balanced" | "gap" | "unknown";
  alreadyOnAccountId?: string | null;
  alreadyOnAccountName?: string | null;
  accountName?: string | null;
  categorizeSource?: BankAisCategorizeSource;
  destination: "actuals" | "logbook";
  /** Depot Holen tape — captain-facing incomplete-history note. */
  depotTape?: BankAisDepotTapeNoteKind | null;
  /** Snapshot Kaufs written this Holen (not booked SECURITY txs). */
  snapshotFilled?: number;
  starterRulesCreated?: number;
  /** The bank wants a sign-in before newer bookings can load. */
  bankSignIn?: boolean;
  /** Set only for the explicit earlier-bookings action. */
  earlierFound?: boolean;
};

export type BankAisSyncOptions = {
  skipVendorReadyWait?: boolean;
  skipSilentRefresh?: boolean;
  skipHouseholdMaintenance?: boolean;
  grokDeadlineAt?: number;
  /** Present only on a captain click. Cron omits it. */
  userAgent?: string | null;
  /** One linked cash account. Not cron, not the normal Holen. */
  earlierBookings?: boolean;
};

function bankAisRefreshCaller(
  adapter: AccountAggregationAdapter,
  actor: AggregationActor,
  linked: BankAisConnectionRow,
): ((vendorRef: string) => Promise<AggregationRemoteRefresh>) | undefined {
  const refresh = adapter.refreshRemoteData;
  if (!refresh) return undefined;
  return (vendorRef) =>
    refresh(vendorRef, actor, {
      updateTaskId: linked.vendorUpdateTaskId,
      onUpdateTask: (taskId) =>
        setBankAisVendorUpdateTask(actor.userId, vendorRef, taskId),
    });
}

export type BankAisSyncBatchItem =
  | ({ ok: true } & BankAisSyncResult)
  | { ok: false; connectionId: string; error: string };

/**
 * Pull booked transactions + balances → budget_transactions + account_statements.
 * Reuses bulk create + Statement check envelope (same path as CAMT/CSV).
 */
export async function syncBankAisConnection(
  actorUserId: string,
  connectionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  customerIp?: string | null,
  options?: BankAisSyncOptions,
): Promise<BankAisSyncResult> {
  if (await demoOwnerSkipsVendor(actorUserId)) {
    return {
      connectionId,
      created: 0,
      skipped: 0,
      createdIds: [],
      statement: null,
      integrityStatus: "unknown",
      destination: "actuals",
    };
  }
  await assertBankOpenBanking(actorUserId);
  await ensurePlatformRuntimeSettingsLoaded();

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    throw new Error("CONNECTION_NOT_FOUND");
  }
  const connection = await withHouseholdLedgerDb(scope, async (db) => {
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
    return row
      ? {
          ...(await mapStoredBankAisConnection(row, scope.householdId)),
          userId: row.userId,
        }
      : null;
  });
  if (!connection) throw new Error("CONNECTION_NOT_FOUND");
  if (!options?.skipHouseholdMaintenance) {
    await healBankAisConnectionList(actorUserId, personFilter).catch(() => {});
    await backfillMissingAisRemoteIdentity(actorUserId, personFilter).catch(
      () => {},
    );
  }
  const catalogRefresh = options?.skipHouseholdMaintenance
    ? Promise.resolve()
    : backfillMissingInstitutionLogos(actorUserId, personFilter).catch(
        () => {},
      );
  const finish = async <T>(value: T): Promise<T> => {
    await catalogRefresh;
    return value;
  };
  assertAggregationSync(connection.provider);
  const adapter = requireAccountAggregationAdapter(connection.provider);
  const writeFilter = householdPersonWriteFilter(connection.userId);
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId: connection.userId,
      filter: writeFilter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }
  const userId = connection.userId;

  if (isBankAisAccessExpired(connection.accessExpiresAt)) {
    await updateConnection(userId, connectionId, {
      status: "expired",
      lastError: "Consent expired — reconnect your bank",
    });
    await setCaptainAccountAisStatus(userId, connection.accountId);
    throw new Error("BANK_AIS_CONSENT_EXPIRED");
  }

  // Ensure linked + provider account (may expand multi-account on complete)
  let linked = connection;
  if (linked.status === "pending" || !linked.providerAccountId) {
    const completed = await completeBankAisRequisition(
      actorUserId,
      connectionId,
      { customerIp },
      writeFilter,
    );
    const next =
      completed.find((c) => c.id === connectionId) ?? completed[0] ?? linked;
    linked = { ...next, userId: linked.userId };
  }
  if (!linked.providerAccountId || linked.status !== "linked") {
    throw new Error("BANK_AIS_NOT_LINKED");
  }
  if (!linked.accountId?.trim()) {
    await updateConnection(userId, connectionId, {
      lastError: bankAisRemoteFeedsLogbook(linked.remoteKind)
        ? "Link this bank to a depot account first"
        : "Link this bank to a cash account first",
    });
    throw new Error("BANK_AIS_ACCOUNT_NOT_LINKED");
  }

  const destination = bankAisSyncDestinationForRemote(linked.remoteKind);
  if (
    options?.earlierBookings &&
    aisCashEarlierLookbackDays(linked.remoteKind) == null
  ) {
    throw new Error("BANK_AIS_EARLIER_UNSUPPORTED");
  }
  if (destination === "logbook") {
    return finish(
      await syncBankAisDepotConnection(
        actorUserId,
        userId,
        adapter,
        linked,
        customerIp,
        options,
      ),
    );
  }

  const hostType = linked.accountId
    ? await withHouseholdLedgerDb(scope, async (db) => {
        const [row] = await db
          .select({ accountType: accounts.accountType })
          .from(accounts)
          .where(eq(accounts.id, linked.accountId as string))
          .limit(1);
        return row?.accountType ?? null;
      })
    : null;
  if (bankAisHostBlocksActualsSync(hostType, linked.remoteKind)) {
    await updateConnection(userId, connectionId, {
      lastError:
        "This bank account is mapped onto a depot. Reassign it to a cash account to load Istwerte.",
    });
    throw new Error(BANK_AIS_HOST_MISMATCH);
  }

  try {
    const vendorRef = bankAisVendorRef(linked);
    const skipWait =
      options?.skipVendorReadyWait ?? aisHolenShouldSkipVendorReadyWait(linked);
    if (vendorRef && !skipWait) {
      await waitForAisVendorReady(vendorRef, {
        userId,
        provider: linked.provider,
      }).catch(() => false);
    }

    const dateTo = new Date().toISOString().slice(0, 10);
    const hasPriorAisBookings = linked.accountId
      ? await accountHasAisBookings(userId, linked.accountId)
      : false;
    const fetchPlan = aisHolenCashFetchPlan({
      earlierBookings: options?.earlierBookings,
      remoteKind: linked.remoteKind,
      hasPriorAisBookings,
      skipSilentRefresh: options?.skipSilentRefresh,
      freshEnoughToSkip: aisHolenShouldSkipSilentRefresh(linked),
    });
    const skipRefresh = fetchPlan.skipRefresh;
    const dateFromDate = new Date();
    dateFromDate.setUTCDate(dateFromDate.getUTCDate() - fetchPlan.days);
    const dateFrom = dateFromDate.toISOString().slice(0, 10);

    const actor = {
      userId,
      customerIp,
      userAgent: options?.userAgent,
    };
    const accountRef = linked.providerAccountId;
    if (!accountRef) throw new Error("BANK_AIS_NOT_LINKED");
    const refreshRemote = bankAisRefreshCaller(adapter, actor, linked);
    const fetchCache = () =>
      Promise.all([
        adapter.fetchTransactions({
          connectionId: linked.id,
          accountRef,
          since: dateFrom,
          actor,
        }),
        adapter.fetchBalances(accountRef, actor).catch(() => []),
        adapter.fetchAccountDetails(accountRef, actor).catch(() => null),
      ]);
    let skippedRefresh = skipRefresh;
    let { data: pulled, vendorRefresh } = await aisHolenPullVendorData({
      vendorRef,
      refresh:
        skippedRefresh || !refreshRemote
          ? undefined
          : (ref) => refreshRemote(ref),
      fetch: fetchCache,
    });
    let [remoteTxs, balances, accountDetails] = pulled;
    if (
      aisHolenShouldRetrySilentRefresh({
        skippedSilentRefresh: skippedRefresh,
        fetchedRowCount: remoteTxs.length,
      }) &&
      refreshRemote
    ) {
      skippedRefresh = false;
      const retried = await aisHolenPullVendorData({
        vendorRef,
        refresh: (ref) => refreshRemote(ref),
        fetch: fetchCache,
      });
      pulled = retried.data;
      vendorRefresh = retried.vendorRefresh;
      [remoteTxs, balances, accountDetails] = pulled;
    }
    const starter = await ensureStarterBudgetRules(
      actorUserId,
      writeFilter,
      "bank_ingest",
    );

    const fullIban = normalizeAisIban(accountDetails?.ibanFull);
    const freshMasked = accountDetails?.ibanMasked ?? linked.ibanMasked;
    const remoteKind =
      parseBankAisRemoteKind(accountDetails?.kind) ??
      accountDetails?.kind ??
      linked.remoteKind;
    const remoteDisplayName =
      accountDetails?.displayName?.trim() || linked.remoteDisplayName;

    const earlierFound = fetchPlan.earlier
      ? aisEarlierBookingsFound(remoteTxs.map((row) => row.bookedOn))
      : undefined;
    const accountKey = bankAisAccountHashKey(fullIban, freshMasked, {
      providerAccountId: linked.providerAccountId,
      kind: remoteKind,
    });
    const last4 = bankAisIbanLast4(fullIban) ?? bankAisIbanLast4(freshMasked);
    const twin =
      linked.accountId && bankAisMayIbanAutoMatch(remoteKind)
        ? await findAisBookingsOnIbanSibling(userId, linked.accountId, {
            last4,
            iban: fullIban,
          })
        : null;
    if (twin) {
      await updateConnection(userId, connectionId, {
        status: "linked",
        remoteKind,
        remoteDisplayName,
      });
      return finish({
        connectionId,
        created: 0,
        createdIds: [],
        skipped: remoteTxs.length,
        statement: null,
        integrityStatus: "unknown",
        alreadyOnAccountId: twin.id,
        alreadyOnAccountName: twin.name,
        accountName: twin.name,
        destination: "actuals",
        starterRulesCreated: starter.created,
        earlierFound,
      });
    }

    const normalized = normalizeRemoteAggregationTransactions(
      remoteTxs,
      linked.provider,
      accountKey,
    );
    const { opening, closing, currency } = extractRemoteBalances(balances);
    const integrity = computeStatementIntegrity({
      opening,
      closing,
      transactions: aisRowsToIntegrityTxs(normalized),
      currency,
    });

    // Backfill empty IBAN / institution on the linked Captain account (legacy links).
    if (linked.accountId) {
      await backfillCaptainAccountFromAisConnection(
        userId,
        linked.accountId,
        linked,
        fullIban,
        accountDetails?.accountHolderName,
      );
    }

    const uiLocale = await getUserLocale(actorUserId);
    const importNote = resolveBudgetImportRunLabel(null, {
      formatLocale: formatLocaleForUiLocale(uiLocale),
      now: new Date(),
    });

    const linkedAccountId = linked.accountId;
    const transactions: BudgetTransactionCreateInput[] = normalized.map(
      (n) => ({
        date: n.date,
        payee: n.description,
        bankPayee: n.bankPayee ?? null,
        amount: n.amount,
        flow: n.flow,
        category: n.flow === "income" ? "Other income" : "Other",
        accountId: linkedAccountId,
        importHash: n.importHash,
        importNote,
        cleared: false,
      }),
    );

    // Membership is a share. Keep the closing snapshot, do not book Istwerte.
    const membershipShare = linked.remoteKind === "membership";
    const bookingTransactions = membershipShare ? [] : transactions;
    const categorizeSource = await categorizeNewAisBookings({
      actorUserId,
      dataUserId: userId,
      locale: uiLocale,
      transactions: bookingTransactions,
      hostAccountId: linkedAccountId,
      grokDeadlineAt: options?.grokDeadlineAt,
    });

    let created = 0;
    let createdIds: string[] = [];
    let skipped = 0;
    let statement: AccountStatementRow | null = null;
    let starterRulesCreated = starter.created;

    if (bookingTransactions.length > 0) {
      const bulk = await createBudgetTransactionsBulk(
        actorUserId,
        {
          transactions: bookingTransactions,
          statement: {
            opening,
            closing,
            currency: currency ?? "EUR",
            periodStart: dateFrom,
            periodEnd: dateTo,
            iban: last4,
            multiStatement: false,
            source: "ais",
            integrityStatus: integrity.status,
            integrityDelta: integrity.delta,
            signedTxSum: integrity.signedTxSum,
            txCount: integrity.txCount,
            fileLabel: linked.institutionName ?? linked.institutionId,
            accountId: linked.accountId,
          },
        },
        writeFilter,
      );
      created = bulk.created.length;
      createdIds = bulk.created.map((row) => row.id);
      skipped = bulk.skipped;
      statement = bulk.statement;
      starterRulesCreated = starter.created || bulk.starterRulesCreated;
    }

    // Aggregates only (L-33): how far back the vendor actually answered.
    const bookedDays = remoteTxs.map((row) => row.bookedOn.slice(0, 10)).sort();
    logger.info("bank_ais.cash_holen", {
      provider: linked.provider,
      remoteKind,
      earlier: fetchPlan.earlier,
      requestedFrom: dateFrom,
      vendorRefresh: skippedRefresh ? "skipped" : (vendorRefresh ?? null),
      vendorTxs: remoteTxs.length,
      oldestBooked: bookedDays[0] ?? null,
      newestBooked: bookedDays.at(-1) ?? null,
      created,
      skipped,
    });

    const stampSyncedAt = aisHolenShouldStampLastSyncedAt(
      aisHolenVendorRefreshForStamp({
        skippedSilentRefresh: skippedRefresh,
        vendorRefresh,
        fetchedRowCount: remoteTxs.length,
      }),
    );
    await updateConnection(userId, connectionId, {
      status: "linked",
      lastError: bankAisLastErrorWithSignIn(
        bankAisCashHolenLastError({
          previous: linked.lastError,
          fetchedRowCount: remoteTxs.length,
        }),
        vendorRefresh === "sca",
      ),
      remoteKind,
      remoteDisplayName,
      ...(stampSyncedAt ? { lastSyncedAt: new Date() } : {}),
      ...(freshMasked && freshMasked !== linked.ibanMasked
        ? { ibanMasked: freshMasked }
        : {}),
    });

    if (linked.accountId) {
      await setCaptainAccountAisStatus(userId, linked.accountId);
      const accountRow = linked.accountId
        ? await withHouseholdLedgerDb(scope, async (db) => {
            const [row] = await db
              .select({
                nativeCurrency: accounts.nativeCurrency,
                accountType: accounts.accountType,
              })
              .from(accounts)
              .where(eq(accounts.id, linked.accountId as string))
              .limit(1);
            return row ?? null;
          })
        : null;
      const eurClosing =
        closing != null &&
        Number.isFinite(closing) &&
        (currency ?? "EUR").toUpperCase() === "EUR" &&
        bankAisNormalizeCurrency(accountRow?.nativeCurrency) === "EUR";
      if (eurClosing) {
        // Never forced: an older dateTo keeps the stored figure (H1).
        await applyHolenCashSnapshot({
          actorUserId,
          snapshot: {
            accountId: linked.accountId,
            balanceEur: membershipShare ? Math.abs(closing) : closing,
            asOfDate: dateTo,
            notesKind: "statement_closing",
            balanceHost: membershipShare ? "membership" : "cash",
          },
          locale: uiLocale,
          personFilter: writeFilter,
          rebuildUserId: userId,
        });
      }
      if (
        linked.remoteKind === "loan" &&
        accountRow?.accountType === "loan" &&
        eurClosing &&
        closing != null
      ) {
        const restschuld = loanRestschuldFromBankSaldo(closing);
        if (restschuld != null) {
          const { updateAccountSettings } = await import(
            "@/lib/captain/accounts"
          );
          await updateAccountSettings(
            actorUserId,
            linked.accountId,
            {
              remainingPrincipal: restschuld,
              remainingPrincipalAsOf: dateTo,
            },
            personFilter,
          ).catch(() => {});
        }
      }
    }

    let accountName: string | null = null;
    if (linked.accountId) {
      accountName = await withHouseholdLedgerDb(scope, async (db) => {
        const [row] = await db
          .select({ name: accounts.name })
          .from(accounts)
          .where(eq(accounts.id, linked.accountId as string))
          .limit(1);
        return row?.name ?? null;
      });
    }

    return finish({
      connectionId,
      created,
      createdIds,
      skipped,
      statement,
      integrityStatus: integrity.status,
      accountName,
      categorizeSource,
      destination: "actuals",
      starterRulesCreated,
      bankSignIn: vendorRefresh === "sca",
      earlierFound,
    });
  } catch (err) {
    const raw =
      err instanceof Error ? err.message.slice(0, 500) : "Sync failed";
    const expired = raw === "BANK_AIS_CONSENT_EXPIRED";
    const persistable = bankAisPersistableLastError(raw);
    if (!expired && bankAisIsInternalLastError(raw)) {
      throw err;
    }
    await updateConnection(userId, connectionId, {
      lastError: bankAisLastErrorWithSignIn(
        bankAisLastErrorKeepingScopeAbsent(
          linked.lastError,
          persistable ?? raw,
        ),
        bankAisIsSignInMarker(linked.lastError),
      ),
      status: expired ? "expired" : connection.status,
    }).catch(() => {});
    await setCaptainAccountAisStatus(
      userId,
      linked.accountId ?? connection.accountId,
    ).catch(() => {});
    throw err;
  }
}

async function syncBankAisDepotConnection(
  actorUserId: string,
  userId: string,
  adapter: ReturnType<typeof requireAccountAggregationAdapter>,
  linked: BankAisConnectionRow,
  customerIp?: string | null,
  options?: BankAisSyncOptions,
): Promise<BankAisSyncResult> {
  try {
    const vendorRef = bankAisVendorRef(linked);
    const skipWait =
      options?.skipVendorReadyWait ?? aisHolenShouldSkipVendorReadyWait(linked);
    const skipRefresh =
      options?.skipSilentRefresh ?? aisHolenShouldSkipSilentRefresh(linked);
    if (vendorRef && !skipWait) {
      const ready = await waitForAisVendorReady(vendorRef, {
        userId,
        provider: linked.provider,
        customerIp,
      }).catch((error: unknown) => {
        logger.warn("bank_ais.depot_vendor_ready_failed", {
          vendorRef: vendorRef.slice(0, 12),
          message: error instanceof Error ? error.message : "error",
        });
        return false;
      });
      if (!ready) {
        logger.warn("bank_ais.depot_vendor_not_ready", {
          vendorRef: vendorRef.slice(0, 12),
        });
      }
    }
    const depotActor = {
      userId,
      customerIp,
      userAgent: options?.userAgent,
    };
    const persist = await persistBankAisDepotToLogbook({
      actorUserId,
      dataUserId: userId,
      adapter,
      connection: linked,
      customerIp,
      userAgent: options?.userAgent,
      skipSilentRefresh: skipRefresh,
      refreshRemote: bankAisRefreshCaller(adapter, depotActor, linked),
    });
    const skippedRefresh = persist.skippedSilentRefresh ?? skipRefresh;
    const stampSyncedAt =
      persist.vendorAttempted &&
      !persist.rebuildFailed &&
      aisHolenShouldStampLastSyncedAt(
        aisHolenVendorRefreshForStamp({
          skippedSilentRefresh: skippedRefresh,
          vendorRefresh: persist.vendorRefresh,
          fetchedRowCount: persist.vendorRowCount + persist.vendorHoldingCount,
        }),
      );
    const lastError = bankAisDepotHolenLastError({
      rebuildFailed: persist.rebuildFailed,
      unmapped: persist.unmapped,
      mappedTxCount: persist.mappedTxCount,
      snapshotFilled: persist.snapshotFilled,
      vendorRowCount: persist.vendorRowCount,
      vendorHoldingCount: persist.vendorHoldingCount,
      vendorMiss: persist.vendorMiss,
    });
    const tape = bankAisDepotHolenTapeKind({
      rebuildFailed: persist.rebuildFailed,
      unmapped: persist.unmapped,
      mappedTxCount: persist.mappedTxCount,
      snapshotFilled: persist.snapshotFilled,
      vendorRowCount: persist.vendorRowCount,
      vendorHoldingCount: persist.vendorHoldingCount,
      vendorMiss: persist.vendorMiss,
    });
    logger.info("bank_ais.depot_sync", {
      connectionId: linked.id.slice(0, 8),
      accountRef: (linked.providerAccountId ?? "").slice(0, 12),
      tape,
      created: persist.created,
      skipped: persist.skipped,
      txSource: persist.txSource,
      vendorRefresh: persist.vendorRefresh,
      vendorMiss: persist.vendorMiss,
      hasLastError: Boolean(lastError),
    });
    const storedLastError = bankAisLastErrorWithSignIn(
      bankAisLastErrorKeepingScopeAbsent(linked.lastError, lastError),
      persist.vendorRefresh === "sca",
    );
    await updateConnection(userId, linked.id, {
      status: "linked",
      lastError: storedLastError,
      ...(stampSyncedAt ? { lastSyncedAt: new Date() } : {}),
    });
    if (linked.accountId) {
      await setCaptainAccountAisStatus(userId, linked.accountId);
    }
    let accountName: string | null = null;
    if (linked.accountId) {
      accountName = await withServiceDb(async (db) => {
        const [row] = await db
          .select({ name: accounts.name })
          .from(accounts)
          .where(eq(accounts.id, linked.accountId as string))
          .limit(1);
        return row?.name ?? null;
      });
    }
    return {
      connectionId: linked.id,
      created: persist.created,
      createdIds: persist.createdIds,
      skipped: persist.skipped,
      statement: null,
      integrityStatus: "unknown",
      accountName,
      destination: "logbook",
      depotTape: parseBankAisDepotTapeLastError(storedLastError),
      snapshotFilled: persist.snapshotFilled,
      bankSignIn: persist.vendorRefresh === "sca",
    };
  } catch (err) {
    const raw =
      err instanceof Error ? err.message.slice(0, 500) : "Sync failed";
    const persistable = bankAisPersistableLastError(raw);
    if (bankAisIsInternalLastError(raw)) throw err;
    await updateConnection(userId, linked.id, {
      lastError: bankAisLastErrorWithSignIn(
        bankAisLastErrorKeepingScopeAbsent(
          linked.lastError,
          persistable ?? raw,
        ),
        bankAisIsSignInMarker(linked.lastError),
      ),
    }).catch(() => {});
    await setCaptainAccountAisStatus(userId, linked.accountId).catch(() => {});
    throw err;
  }
}
