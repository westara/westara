import "server-only";

/**
 * Depot / securities AIS persist — Logbook + Fleet only.
 * Never writes budget_transactions. Booked trades first; if AIS sent open
 * positions and no Depotumsätze, fill missing instruments from holdings.
 */

import { and, eq, like, or } from "drizzle-orm";
import type {
  AccountAggregationAdapter,
  AggregationRemoteRefresh,
  RemoteSecuritiesTransactionsResult,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  BANK_AIS_DEPOT_HOLDING_NOTE,
  bankAisDepotHoldingToDraft,
  bankAisDepotHoldingToLogbookDraft,
  bankAisDepotHolenTapeKind,
  bankAisDepotMayFillMissingLots,
  bankAisDepotSnapshotFillsMissingBook,
  bankAisDepotStoredHashSetHasCousin,
  bankAisDepotTransactionToLogbookDraft,
  captainTickerFromIdentityRefs,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import {
  aisHolenPullVendorData,
  aisHolenShouldRetrySilentRefresh,
} from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import {
  type BankAisConnectionRow,
  bankAisAccountTypeFeedsActuals,
  bankAisVendorRef,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { rebuildAllBudgetTransactionRollups } from "@/lib/captain/budget/budget-transactions-rollup";
import { rebuildAllHoldingsWithDb } from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import {
  DEFAULT_PORTFOLIO_BASE,
  isFxRateMissingError,
} from "@/lib/captain/fx/fx-shared";
import { upsertImportInstrumentsWithDb } from "@/lib/captain/import/import-instruments";
import { activitySymbolsThatCanOpenHoldings } from "@/lib/captain/import/import-symbol-quota-shared";
import { toDecimalString } from "@/lib/captain/reports/logbook-form-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import { resolveTransactionBaseAmounts } from "@/lib/captain/reports/transaction-fx-shared";

import {
  accounts,
  budgetTransactions,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import { logger } from "@/lib/logger";

export type BankAisDepotSyncCounts = {
  created: number;
  skipped: number;
  createdIds: string[];
  /** Raw vendor rows before mapping — 0 means the bank sent no depot data. */
  vendorRowCount: number;
  /** True when the adapter ran a depot method without throwing. */
  vendorAttempted: boolean;
  /** Securities rows the vendor sent but we could not map. */
  unmapped: number;
  /** Mapped securities transactions (before skip). */
  mappedTxCount: number;
  /** Opening lots written from vendor positions when no bookings. */
  snapshotFilled: number;
  /** Vendor position rows (identity, and opening lots when no bookings). */
  vendorHoldingCount: number;
  /** Vendor holdings that did not map to an instrument identity. */
  unmappedHoldings: number;
  /** Holdings rebuild threw after we already wrote Logbook rows. */
  rebuildFailed: boolean;
  /** Silent vendor pull result — lastSyncedAt only on updated / sca. */
  vendorRefresh: AggregationRemoteRefresh | null;
  /** Adapter path that produced the tape. */
  txSource: string | null;
  /** Optional depot GET was 400/404/405. */
  vendorMiss: boolean;
  /** True when this Holen never ran backgroundUpdate. */
  skippedSilentRefresh?: boolean;
};

function decimalOrZero(value: number | null | undefined): string {
  return toDecimalString(value ?? 0) ?? "0";
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ((error as { code?: string }).code === "23505") return true;
  const cause = (error as { cause?: unknown }).cause;
  return Boolean(
    cause &&
      typeof cause === "object" &&
      (cause as { code?: string }).code === "23505",
  );
}

export async function purgeLeakedDepotActuals(
  actorUserId: string,
  accountId: string,
  dataUserId: string = actorUserId,
): Promise<number> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, {
    kind: "person",
    userId: dataUserId,
  });
  const deleted = await withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .delete(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, dataUserId),
          eq(budgetTransactions.accountId, accountId),
          like(budgetTransactions.importHash, "bankais:%"),
        ),
      )
      .returning({ id: budgetTransactions.id });
    return rows.length;
  });
  if (deleted > 0) {
    await rebuildAllBudgetTransactionRollups(actorUserId, {
      kind: "person",
      userId: dataUserId,
    });
  }
  return deleted;
}

export async function persistBankAisDepotToLogbook(input: {
  actorUserId: string;
  dataUserId: string;
  adapter: AccountAggregationAdapter;
  connection: BankAisConnectionRow;
  customerIp?: string | null;
  userAgent?: string | null;
  skipSilentRefresh?: boolean;
  /** Captain Holen passes a caller that carries PSU headers and the open task. */
  refreshRemote?: (
    vendorRef: string,
  ) => Promise<AggregationRemoteRefresh | undefined>;
}): Promise<BankAisDepotSyncCounts> {
  const {
    actorUserId,
    dataUserId,
    adapter,
    connection,
    customerIp,
    userAgent,
    skipSilentRefresh,
  } = input;
  const accountId = connection.accountId?.trim();
  const accountRef = connection.providerAccountId?.trim();
  if (!accountId || !accountRef) {
    throw new Error("BANK_AIS_ACCOUNT_NOT_LINKED");
  }

  const ledger = await resolveHouseholdLedgerScope(actorUserId, {
    kind: "person",
    userId: dataUserId,
  });
  const hostType = await withHouseholdLedgerDb(ledger, async (db) => {
    const [row] = await db
      .select({ accountType: accounts.accountType })
      .from(accounts)
      .where(eq(accounts.id, accountId))
      .limit(1);
    return row?.accountType ?? null;
  });
  // Only a depot shell can hold leaked Istwerte. Never wipe Giro bankais rows
  // if this SECURITY remote was mapped onto a cash account.
  if (!bankAisAccountTypeFeedsActuals(hostType)) {
    await purgeLeakedDepotActuals(actorUserId, accountId, dataUserId);
  }

  const actor = { userId: dataUserId, customerIp, userAgent };
  const vendorRef = bankAisVendorRef(connection);

  const canFetchTxs = Boolean(adapter.fetchSecuritiesTransactions);
  const canFetchHoldings = Boolean(adapter.fetchHoldings);
  const vendorAttempted = canFetchTxs || canFetchHoldings;
  const providedRefresh = input.refreshRemote;
  const adapterRefresh = adapter.refreshRemoteData;
  const refreshRemote:
    | ((vendorRef: string) => Promise<AggregationRemoteRefresh | undefined>)
    | null = providedRefresh
    ? (vendorRef) => providedRefresh(vendorRef)
    : adapterRefresh
      ? (vendorRef) => adapterRefresh(vendorRef, actor)
      : null;
  const fetchDepotCache = async () => {
    const holdings =
      canFetchHoldings && adapter.fetchHoldings
        ? await adapter.fetchHoldings(accountRef, actor)
        : [];
    const emptyTxs: RemoteSecuritiesTransactionsResult = {
      rows: [],
      unmapped: 0,
    };
    const fetchTxs = (since: string | null) =>
      canFetchTxs && adapter.fetchSecuritiesTransactions
        ? adapter.fetchSecuritiesTransactions({
            connectionId: connection.id,
            accountRef,
            since,
            actor,
          })
        : Promise.resolve(emptyTxs);
    // Full vendor cache for this SECURITY remote — skip is per depot
    // account. Cash Istwerte stays on the 90-day window. If the bank
    // 400s without a date (treated as empty miss), retry the last 90 days.
    let txFetch = await fetchTxs(null);
    if (txFetch.rows.length === 0 && txFetch.unmapped === 0) {
      const dateFromDate = new Date();
      dateFromDate.setUTCDate(dateFromDate.getUTCDate() - 90);
      const dateFrom = dateFromDate.toISOString().slice(0, 10);
      logger.info("bank_ais.depot_trades_retry_dated", {
        accountRef: accountRef.slice(0, 12),
        holdings: holdings.length,
      });
      txFetch = await fetchTxs(dateFrom);
    }
    return [txFetch, holdings] as const;
  };
  let skippedRefresh = Boolean(skipSilentRefresh);
  let { data: pulled, vendorRefresh } = await aisHolenPullVendorData({
    vendorRef,
    refresh:
      skippedRefresh || !refreshRemote
        ? undefined
        : (ref) => refreshRemote(ref),
    fetch: fetchDepotCache,
  });
  let [txFetch, holdings] = pulled;
  if (
    aisHolenShouldRetrySilentRefresh({
      skippedSilentRefresh: skippedRefresh,
      fetchedRowCount: txFetch.rows.length + holdings.length,
    }) &&
    refreshRemote
  ) {
    skippedRefresh = false;
    const retried = await aisHolenPullVendorData({
      vendorRef,
      refresh: (ref) => refreshRemote(ref),
      fetch: fetchDepotCache,
    });
    pulled = retried.data;
    vendorRefresh = retried.vendorRefresh;
    [txFetch, holdings] = pulled;
  }
  const remoteTxs = txFetch.rows;
  let unmapped = txFetch.unmapped;
  if (txFetch.unmappedTypes && txFetch.unmappedTypes.length > 0) {
    logger.warn("bank_ais.depot_trades_unmapped_types", {
      accountRef: accountRef.slice(0, 12),
      types: txFetch.unmappedTypes.slice(0, 8),
      unmapped,
    });
  }

  const instrumentRefs = await withHouseholdLedgerDb(ledger, async (db) =>
    db
      .select({
        symbol: userInstruments.symbol,
        name: userInstruments.name,
        isin: userInstruments.isin,
        wkn: userInstruments.wkn,
      })
      .from(userInstruments)
      .where(eq(userInstruments.userId, dataUserId)),
  );

  const holdingsResolved = holdings.map((holding) => {
    const symbol = captainTickerFromIdentityRefs(holding, instrumentRefs);
    return symbol && symbol !== holding.symbol
      ? { ...holding, symbol }
      : holding;
  });
  const drafts = remoteTxs
    .map((tx) =>
      bankAisDepotTransactionToLogbookDraft(tx, {
        provider: connection.provider,
        accountRef,
      }),
    )
    .filter((row): row is NonNullable<typeof row> => row != null)
    .map((row) => {
      const symbol = captainTickerFromIdentityRefs(row, instrumentRefs);
      return symbol && symbol !== row.symbol ? { ...row, symbol } : row;
    });
  const holdingDrafts = holdingsResolved
    .map(bankAisDepotHoldingToDraft)
    .filter((row): row is NonNullable<typeof row> => row != null)
    .map((row) => {
      const symbol = captainTickerFromIdentityRefs(row, instrumentRefs);
      return symbol && symbol !== row.symbol ? { ...row, symbol } : row;
    });
  const snapshotDrafts = bankAisDepotMayFillMissingLots(adapter)
    ? holdingsResolved
        .map((holding) =>
          bankAisDepotHoldingToLogbookDraft(holding, {
            provider: connection.provider,
            accountRef,
          }),
        )
        .filter((row): row is NonNullable<typeof row> => row != null)
        .map((row) => {
          const symbol = captainTickerFromIdentityRefs(row, instrumentRefs);
          return symbol && symbol !== row.symbol ? { ...row, symbol } : row;
        })
    : [];

  unmapped += remoteTxs.length - drafts.length;
  const unmappedHoldings = holdings.length - holdingDrafts.length;
  if (unmappedHoldings > 0) {
    logger.warn("bank_ais.depot_holdings_unmapped", {
      accountRef: accountRef.slice(0, 12),
      unmappedHoldings,
      mapped: holdingDrafts.length,
    });
  }

  const vendorRowCount = remoteTxs.length + holdings.length;
  const vendorMiss = Boolean(txFetch.vendorMiss);
  const tape = bankAisDepotHolenTapeKind({
    rebuildFailed: false,
    unmapped,
    mappedTxCount: drafts.length,
    vendorRowCount,
    vendorHoldingCount: holdings.length,
    vendorMiss,
  });
  logger.info("bank_ais.depot_holen", {
    accountRef: accountRef.slice(0, 12),
    provider: connection.provider,
    vendorRefresh,
    txSource: txFetch.source ?? null,
    vendorMiss,
    tape,
    vendorTxs: remoteTxs.length,
    vendorHoldings: holdings.length,
    mappedTxs: drafts.length,
    holdingIdentity: holdingDrafts.length,
    unmapped,
    unmappedHoldings,
    unmappedTypes: txFetch.unmappedTypes?.slice(0, 8) ?? [],
    mappedIsins: [
      ...new Set(
        [...drafts, ...holdingDrafts]
          .map((row) => row.isin)
          .filter((isin): isin is string => Boolean(isin)),
      ),
    ].slice(0, 12),
  });
  if (tape !== "ok") {
    logger.warn("bank_ais.depot_holen_tape", {
      accountRef: accountRef.slice(0, 12),
      tape,
      vendorRefresh,
      txSource: txFetch.source ?? null,
      vendorMiss,
      vendorTxs: remoteTxs.length,
      vendorHoldings: holdings.length,
      unmapped,
    });
  }

  const createdIds: string[] = [];
  let skipped = 0;
  let skippedFxMissing = 0;
  let snapshotFilled = 0;
  let rebuildFailed = false;
  let purgedSnapshots = 0;

  await assertSymbolQuotaForSymbols(
    actorUserId,
    activitySymbolsThatCanOpenHoldings(
      [...drafts, ...snapshotDrafts].map((row) => ({
        symbol: row.symbol,
        transactionType: row.transactionType,
        quantity: row.quantity,
        accountKey: accountId,
      })),
    ),
  );

  await withHouseholdLedgerDb(ledger, async (db) => {
    const removed = await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, dataUserId),
          eq(transactions.accountId, accountId),
          or(
            eq(transactions.notes, BANK_AIS_DEPOT_HOLDING_NOTE),
            like(transactions.importHash, "bankais:%:sec:%:pos:%"),
          ),
        ),
      )
      .returning({ id: transactions.id });
    purgedSnapshots = removed.length;

    const remaining = await db
      .select({
        importHash: transactions.importHash,
        symbol: transactions.symbol,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, dataUserId),
          eq(transactions.accountId, accountId),
        ),
      );
    const existing = new Set<string>();
    const instrumentBySymbol = new Map(
      instrumentRefs.map((ref) => [ref.symbol, ref]),
    );
    const booked = remaining.map((row) => {
      if (row.importHash) existing.add(row.importHash);
      const instrument = instrumentBySymbol.get(row.symbol);
      return {
        symbol: row.symbol,
        isin: instrument?.isin ?? null,
        wkn: instrument?.wkn ?? null,
      };
    });
    const lots = [
      ...drafts,
      ...bankAisDepotSnapshotFillsMissingBook({
        snapshots: snapshotDrafts,
        booked: [...booked, ...drafts],
      }),
    ];

    for (const draft of lots) {
      if (existing.has(draft.importHash)) {
        skipped += 1;
        continue;
      }
      if (bankAisDepotStoredHashSetHasCousin(draft.importHash, existing)) {
        skipped += 1;
        continue;
      }
      const txCurrency = draft.currency || DEFAULT_PORTFOLIO_BASE;
      let fxRate = 1;
      let amountEur = draft.amount;
      let feeBase = 0;
      let taxBase = 0;
      if (txCurrency !== DEFAULT_PORTFOLIO_BASE) {
        let resolved: Awaited<ReturnType<typeof resolveTransactionBaseAmounts>>;
        try {
          resolved = await resolveTransactionBaseAmounts({
            currency: txCurrency,
            transactionDate: draft.transactionDate,
            amountNative: draft.amount,
            fee: 0,
            tax: 0,
            getHistoricalFxRate,
          });
        } catch (err) {
          if (!isFxRateMissingError(err)) throw err;
          // Left unbooked so a later Holen retries once a rate exists.
          skippedFxMissing += 1;
          continue;
        }
        fxRate = resolved.fxRate;
        amountEur = normalizeTransactionAmountEur(
          draft.transactionType,
          resolved.amountBase,
        );
        feeBase = resolved.feeBase;
        taxBase = resolved.taxBase;
      }
      try {
        const [inserted] = await db
          .insert(transactions)
          .values({
            userId: dataUserId,
            accountId,
            symbol: draft.symbol,
            name: draft.name,
            transactionType: draft.transactionType,
            quantity: decimalOrZero(draft.quantity),
            price: toDecimalString(draft.price),
            amount: decimalOrZero(draft.amount),
            fee: "0",
            tax: "0",
            currency: txCurrency,
            fxRate: decimalOrZero(fxRate),
            amountEur: decimalOrZero(amountEur),
            feeBase: decimalOrZero(feeBase),
            taxBase: decimalOrZero(taxBase),
            transactionDate: draft.transactionDate,
            notes: draft.notes,
            importHash: draft.importHash,
            externalRef: draft.importHash,
          })
          .returning({ id: transactions.id });
        if (inserted?.id) {
          createdIds.push(inserted.id);
          existing.add(draft.importHash);
          if (draft.notes === BANK_AIS_DEPOT_HOLDING_NOTE) {
            snapshotFilled += 1;
          }
        }
      } catch (error) {
        if (isUniqueViolation(error)) {
          skipped += 1;
          existing.add(draft.importHash);
          continue;
        }
        throw error;
      }
    }

    const shouldRebuild = createdIds.length > 0 || purgedSnapshots > 0;
    if (drafts.length > 0 || holdingDrafts.length > 0) {
      try {
        await upsertImportInstrumentsWithDb(db, dataUserId, {
          transactions: [...drafts, ...snapshotDrafts].map((row) => ({
            symbol: row.symbol,
            name: row.name,
            isin: row.isin,
            wkn: row.wkn,
          })),
          holdings: holdingDrafts.map((row) => ({
            symbol: row.symbol,
            name: row.name,
            assetClass: "us_equity" as const,
            isin: row.isin,
            wkn: row.wkn,
          })),
        });
      } catch (error) {
        logger.warn("bank_ais.depot_instruments_failed", {
          accountId: accountId.slice(0, 8),
          message: error instanceof Error ? error.message : "error",
        });
      }
    }
    if (shouldRebuild) {
      try {
        await rebuildAllHoldingsWithDb(db, dataUserId);
      } catch (error) {
        rebuildFailed = true;
        logger.warn("bank_ais.depot_rebuild_failed", {
          accountId: accountId.slice(0, 8),
          message: error instanceof Error ? error.message : "error",
        });
      }
    }
  });

  if (createdIds.length > 0 || purgedSnapshots > 0) {
    await revalidateFleetBridgeCachesForActorAndOwner(actorUserId, dataUserId);
  }
  logger.info("bank_ais.depot_holen_commit", {
    accountRef: accountRef.slice(0, 12),
    created: createdIds.length,
    skipped,
    skippedFxMissing,
    purgedSnapshots,
    rebuildFailed,
  });
  if (skippedFxMissing > 0) {
    logger.warn("bank_ais.depot_fx_missing", {
      accountRef: accountRef.slice(0, 12),
      skippedFxMissing,
    });
  }
  return {
    created: createdIds.length,
    skipped,
    createdIds,
    vendorRowCount,
    vendorAttempted,
    unmapped,
    mappedTxCount: drafts.length,
    snapshotFilled,
    vendorHoldingCount: holdings.length,
    unmappedHoldings,
    rebuildFailed,
    vendorRefresh,
    txSource: txFetch.source ?? null,
    vendorMiss,
    skippedSilentRefresh: skippedRefresh,
  };
}
