import "server-only";

import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import {
  type EtoroClientKeys,
  type EtoroInstrumentBreakdown,
  type EtoroInstrumentMeta,
  type EtoroTradeHistoryRow,
  fetchEtoroCashTransactions,
  fetchEtoroInstrumentBreakdown,
  fetchEtoroInstruments,
  fetchEtoroTradeHistory,
} from "@/lib/captain/etoro-connect/etoro-client";
import { syncEtoroCashAccounts } from "@/lib/captain/etoro-connect/etoro-connect-cash";
import { ensureEtoroCopyBook } from "@/lib/captain/etoro-connect/etoro-connect-copy";
import { syncEtoroCryptoWallets } from "@/lib/captain/etoro-connect/etoro-connect-crypto";
import {
  etoroConnectSyncBudgetMs,
  isEtoroConnectSyncEnabled,
} from "@/lib/captain/etoro-connect/etoro-connect-enabled";
import { mapEtoroConnectError } from "@/lib/captain/etoro-connect/etoro-connect-error-shared";
import {
  classifyEtoroCashKind,
  collectEtoroHistoryWindows,
  type EtoroApiClosedTrade,
  type EtoroBookedOpen,
  emptyEtoroSkipCounts,
  etoroCopyLotNeedsBook,
  etoroHistoryCursorAfterFetch,
  etoroHistoryWindowsToFetch,
  etoroOrderBookingsFromCloses,
  etoroPositionIdFromOpenRef,
  ingestibleOpenQty,
  mapEtoroApiCashMove,
  mapEtoroApiClosedTrade,
  mapEtoroApiDividend,
  mapEtoroBreakdownOpens,
} from "@/lib/captain/etoro-connect/etoro-connect-ingest-shared";
import { loadEtoroConnectSecrets } from "@/lib/captain/etoro-connect/etoro-connect-service";
import {
  ETORO_CONNECT_PARTIAL_CODE,
  type EtoroConnectSyncResult,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";
import { etoroIsoDateOnly } from "@/lib/captain/etoro-connect/etoro-connect-vendor-shared";
import { rebuildAllHoldingsWithDb } from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { prefetchHistoricalFxRates } from "@/lib/captain/fx/fx-service";
import { isFxRateMissingError } from "@/lib/captain/fx/fx-shared";
import {
  buildImportHashFields,
  mapTransactionType,
} from "@/lib/captain/import/import-parser-shared";
import { brokerRowsThatCanOpenHoldings } from "@/lib/captain/import/import-symbol-quota-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import { isEtoroImportExternalRef } from "@/lib/captain/import/parsers/etoro-parser";
import { toDecimalString } from "@/lib/captain/reports/logbook-form-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import { resolveTransactionBaseAmounts } from "@/lib/captain/reports/transaction-fx-shared";
import { type CaptainDb, withServiceDb } from "@/lib/db";
import {
  accounts,
  etoroConnectConnections,
  holdings,
  transactions,
} from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import { demoOwnerSkipsVendor } from "@/lib/demo/demo-vendor-guard";
import { notDemoUserSql } from "@/lib/demo/not-demo-tenant-sql";
import { EntitlementError } from "@/lib/entitlements/access";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import { householdPersonWriteFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

function decimalOrZero(value: number | null | undefined): string {
  return toDecimalString(value ?? 0) ?? "0";
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function listEtoroConnectForCron(
  limit = 40,
): Promise<Array<{ userId: string; connectionId: string }>> {
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isEtoroConnectSyncEnabled()) return [];
  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        userId: etoroConnectConnections.userId,
        id: etoroConnectConnections.id,
      })
      .from(etoroConnectConnections)
      .where(
        and(
          inArray(etoroConnectConnections.status, ["active", "error"]),
          notDemoUserSql(sql`${etoroConnectConnections.userId}`),
        ),
      )
      .orderBy(
        sql`case when ${etoroConnectConnections.status} = 'error' then 1 else 0 end`,
        asc(etoroConnectConnections.lastSyncedAt),
      )
      .limit(limit);
    return rows.map((r) => ({ userId: r.userId, connectionId: r.id }));
  });
}

export async function markEtoroConnectSyncError(
  userId: string,
  connectionId: string,
  message: string,
): Promise<void> {
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(etoroConnectConnections)
      .set({
        status: "error",
        lastError: mapEtoroConnectError(message).code,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(etoroConnectConnections.id, connectionId),
          eq(etoroConnectConnections.userId, userId),
        ),
      );
  });
}

function brokerRowCurrency(row: BrokerTransactionRow): string {
  return String(row.Currency ?? "USD")
    .toUpperCase()
    .slice(0, 3);
}

async function loadEtoroExternalRefs(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<Set<string>> {
  const existing = await db
    .select({ ref: transactions.externalRef })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, accountId),
        isNotNull(transactions.externalRef),
        sql`${transactions.externalRef} like 'etoro:%'`,
      ),
    );
  return new Set(
    existing.map((r) => r.ref).filter((r): r is string => Boolean(r)),
  );
}

async function persistBrokerRows(input: {
  userId: string;
  accountId: string;
  rows: BrokerTransactionRow[];
  pendingSymbols?: readonly string[];
}): Promise<{
  imported: number;
  skippedExisting: number;
  skippedFxMissing: number;
  sample: { symbol: string; type: string } | null;
  openedSymbols: string[];
}> {
  const { userId, accountId, rows } = input;
  const openedSymbols = brokerRowsThatCanOpenHoldings(rows);
  await assertSymbolQuotaForSymbols(userId, openedSymbols, {
    pendingSymbols: input.pendingSymbols,
  });
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  let imported = 0;
  let skippedExisting = 0;
  let skippedFxMissing = 0;
  let sample: { symbol: string; type: string } | null = null;

  const knownRefs = await withHouseholdLedgerDb(scope, (db) =>
    loadEtoroExternalRefs(db, userId, accountId),
  );
  const fxLookup = await prefetchHistoricalFxRates(
    rows
      .filter((row) => !knownRefs.has(String(row["External Ref"] ?? "").trim()))
      .map((row) => ({
        currency: brokerRowCurrency(row),
        date: String(row.Date),
      })),
  );

  await withHouseholdLedgerWrite(scope, async (db) => {
    const refs = await loadEtoroExternalRefs(db, userId, accountId);

    for (const row of rows) {
      const txType = mapTransactionType(String(row.Type));
      const ref = String(row["External Ref"] ?? "").trim();
      if (!txType || !isEtoroImportExternalRef(ref)) continue;
      if (refs.has(ref)) {
        skippedExisting += 1;
        continue;
      }
      const qty = Math.abs(Number(row.Qty ?? 0));
      const price =
        row.Price != null && row.Price !== ""
          ? Math.abs(Number(row.Price))
          : undefined;
      const amount = Math.abs(Number(row.Amount ?? 0));
      const fee = Math.abs(Number(row.Fee ?? 0));
      const currency = brokerRowCurrency(row);
      const date = String(row.Date);
      const hash = buildImportHashFields({
        date,
        account: accountId,
        symbol: String(row.Symbol),
        type: txType,
        qty,
        price,
        externalRef: ref,
      });
      let resolved: Awaited<ReturnType<typeof resolveTransactionBaseAmounts>>;
      try {
        resolved = await resolveTransactionBaseAmounts({
          currency,
          transactionDate: date,
          amountNative: amount || (price != null ? qty * price : 0),
          fee,
          tax: 0,
          getHistoricalFxRate: fxLookup,
        });
      } catch (err) {
        if (!isFxRateMissingError(err)) throw err;
        // Left unbooked so a later sync retries once a rate exists.
        skippedFxMissing += 1;
        continue;
      }
      const amountEur = normalizeTransactionAmountEur(
        txType,
        resolved.amountBase,
      );
      try {
        const inserted = await db
          .insert(transactions)
          .values({
            userId,
            accountId,
            symbol: String(row.Symbol),
            name: row.Name ? String(row.Name) : null,
            transactionType: txType,
            quantity: decimalOrZero(qty),
            price: price != null ? decimalOrZero(price) : null,
            amount: decimalOrZero(resolved.amountNative),
            fee: decimalOrZero(fee),
            tax: "0",
            currency,
            fxRate: decimalOrZero(resolved.fxRate),
            amountEur: decimalOrZero(amountEur),
            feeBase: decimalOrZero(resolved.feeBase),
            taxBase: decimalOrZero(resolved.taxBase),
            transactionDate: date,
            importHash: hash.importHash,
            externalRef: ref,
          })
          .onConflictDoNothing()
          .returning({ id: transactions.id });
        if (inserted.length === 0) {
          skippedExisting += 1;
          refs.add(ref);
          continue;
        }
        refs.add(ref);
        imported += 1;
        if (!sample) {
          sample = { symbol: String(row.Symbol), type: txType };
        }
      } catch (err) {
        if (isPostgresUniqueViolation(err)) {
          skippedExisting += 1;
          refs.add(ref);
          continue;
        }
        throw err;
      }
    }
  });

  if (skippedFxMissing > 0) {
    logger.warn("etoro_connect.fx_missing", { skippedFxMissing });
  }
  return { imported, skippedExisting, skippedFxMissing, sample, openedSymbols };
}

function instrumentIdsFromHistory(rows: EtoroTradeHistoryRow[]): number[] {
  return rows
    .map((row) => row.instrumentId)
    .filter((id): id is number => Number.isFinite(id) && (id ?? 0) > 0);
}

function instrumentIdsFromBreakdown(
  breakdown: EtoroInstrumentBreakdown | null,
): number[] {
  const ids: number[] = [];
  for (const inst of breakdown?.instruments ?? []) {
    if (inst.instrumentId) ids.push(inst.instrumentId);
    for (const pos of inst.positions ?? []) {
      if (pos.instrumentId) ids.push(pos.instrumentId);
    }
  }
  return ids;
}

function enrichTrades(
  rows: EtoroTradeHistoryRow[],
  catalog: Map<number, EtoroInstrumentMeta>,
): EtoroApiClosedTrade[] {
  return rows.map((row) => {
    const meta = row.instrumentId ? catalog.get(row.instrumentId) : undefined;
    return {
      positionId: row.positionId ?? "",
      instrumentId: row.instrumentId,
      isBuy: row.isBuy,
      direction: row.isBuy === false ? "short" : "long",
      leverage: row.leverage,
      openRate: row.openRate,
      closeRate: row.closeRate,
      openTimestamp: row.openTimestamp,
      closeTimestamp: row.closeTimestamp,
      units: row.units,
      fees: row.fees,
      socialTradeId: row.socialTradeId,
      parentPositionId: row.parentPositionId,
      orderId: row.orderId,
      symbol: meta?.symbol ?? null,
      name: meta?.displayName ?? meta?.name ?? meta?.symbol ?? null,
      isin: meta?.isin ?? null,
      assetType: meta?.assetType ?? meta?.instrumentType ?? null,
      currency: "USD",
    };
  });
}

type HistoryWindowFetch = {
  trades: EtoroTradeHistoryRow[];
  completedOldest: string | null;
  partial: boolean;
};

async function fetchHistoryWindows(
  keys: EtoroClientKeys,
  windows: string[],
  deadlineMs: number,
): Promise<HistoryWindowFetch> {
  const result = await collectEtoroHistoryWindows<EtoroTradeHistoryRow>({
    windows,
    deadlineMs,
    fetchPage: (minDate, page, pageSize) =>
      fetchEtoroTradeHistory(keys, { minDate, page, pageSize }),
  });
  if (result.stoppedCode && result.stoppedCode !== "DEADLINE") {
    logger.warn("etoro_connect.history_window_stopped", {
      code: result.stoppedCode,
      minDate: result.stoppedMinDate,
    });
  }
  return {
    trades: result.trades,
    completedOldest: result.completedOldest,
    partial: result.partial,
  };
}

export type EtoroConnectSyncOptions = {
  /** Caller's remaining time (cron). Caps the env sync budget, never raises it. */
  budgetMs?: number;
};

function effectiveEtoroSyncBudgetMs(options?: EtoroConnectSyncOptions): number {
  const envBudget = etoroConnectSyncBudgetMs();
  const cap = options?.budgetMs;
  if (cap == null || !Number.isFinite(cap) || cap <= 0) return envBudget;
  return Math.min(envBudget, Math.floor(cap));
}

export async function syncEtoroHistory(
  userId: string,
  connectionId: string,
  runId = randomUUID(),
  options?: EtoroConnectSyncOptions,
): Promise<EtoroConnectSyncResult> {
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isEtoroConnectSyncEnabled()) throw new Error("CONNECT_DISABLED");
  const loaded = await loadEtoroConnectSecrets(userId, connectionId);
  if (!loaded) throw new Error("CONNECTION_NOT_FOUND");
  const { row } = loaded;
  const started = Date.now();
  const deadlineMs = started + effectiveEtoroSyncBudgetMs(options);
  const keys: EtoroClientKeys = { ...loaded.keys, deadlineMs };
  const skipped = emptyEtoroSkipCounts();
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);

  const account = await withHouseholdLedgerDb(scope, async (db) => {
    const [acct] = await db
      .select({
        name: accounts.name,
        nativeCurrency: accounts.nativeCurrency,
      })
      .from(accounts)
      .where(eq(accounts.id, row.accountId))
      .limit(1);
    return acct ?? null;
  });
  const accountName = account?.name ?? "eToro";

  const windows = etoroHistoryWindowsToFetch({
    todayIso: todayIso(),
    cursorMinDate: row.historyCursorMinDate,
  });
  const oldestWindow = windows[windows.length - 1] ?? null;

  if (!oldestWindow) {
    const cash = await snapshotEtoroCashQuietly({
      userId,
      connectionId,
      depotAccountId: row.accountId,
      keys,
      deadlineMs,
    });
    await withHouseholdLedgerWrite(scope, async (db) => {
      await rebuildAllHoldingsWithDb(db, userId);
    });
    const openQtyGap = await computeOpenQtyGap(userId, row.accountId, null);
    await stampSync(userId, connectionId, {
      partial: false,
      imported: cash.updated,
      skipped,
      openQtyGap,
      cursor: etoroIsoDateOnly(row.historyCursorMinDate),
      error: null,
      runId,
      started,
    });
    await revalidateFleetBridgeCachesForActorAndOwner(userId, userId);
    return {
      imported: cash.updated,
      skippedExisting: 0,
      skippedCfd: 0,
      skippedLeverage: 0,
      skippedCopy: 0,
      skippedUnmapped: 0,
      cashAccounts: cash.updated,
      importedSample: null,
      cashSkipReason: cash.skipReason,
      partial: false,
      openQtyGap,
    };
  }

  const openBookP = fetchEtoroInstrumentBreakdown(keys, {
    cid: row.realCid,
  }).catch((err) => {
    const code = err instanceof Error ? err.message : "";
    logger.warn("etoro_connect.open_skipped", { code, runId });
    return null;
  });
  const history = await fetchHistoryWindows(keys, windows, deadlineMs);
  const trades = history.trades;

  const breakdown = await openBookP;

  const catalog = await fetchEtoroInstruments(keys, [
    ...instrumentIdsFromHistory(trades),
    ...instrumentIdsFromBreakdown(breakdown),
  ]);
  const enriched = enrichTrades(trades, catalog);
  const needsCopyBook =
    enriched.some((trade) => etoroCopyLotNeedsBook(trade)) ||
    Boolean(
      breakdown?.instruments?.some((inst) =>
        inst.positions?.some((pos) =>
          etoroCopyLotNeedsBook({
            socialTradeId: pos.socialTradeId,
            leverage: pos.leverage,
            direction: pos.direction,
            symbol: pos.symbol ?? inst.symbol,
            settlementType: pos.settlementType,
            isin: pos.isin,
          }),
        ),
      ),
    );
  const copyBook = await ensureEtoroCopyBook({
    userId,
    connectionId,
    depotAccountId: row.accountId,
    createIfMissing: needsCopyBook,
  });
  const copyMapOptions = { copyAccountName: copyBook?.name ?? null };
  const mapped: BrokerTransactionRow[] = [];
  const opens = mapEtoroBreakdownOpens(
    breakdown,
    catalog,
    accountName,
    skipped,
    copyMapOptions,
  );
  mapped.push(...opens.rows);
  const openPositionIds = new Set(opens.openIds);
  const openSymbolById = new Map(opens.openSymbols);

  const openRefAccountIds = [row.accountId];
  if (copyBook) openRefAccountIds.push(copyBook.accountId);
  const existingOpenRefs = await withHouseholdLedgerDb(scope, async (db) => {
    return db
      .select({
        ref: transactions.externalRef,
        symbol: transactions.symbol,
        accountId: transactions.accountId,
        quantity: transactions.quantity,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.accountId, openRefAccountIds),
          sql`${transactions.externalRef} like 'etoro:pos:%:open'`,
        ),
      );
  });
  const bookedByPositionId = new Map<string, EtoroBookedOpen>();
  for (const openRow of opens.rows) {
    const posId = etoroPositionIdFromOpenRef(openRow["External Ref"]);
    const symbol = openRow.Symbol?.trim();
    if (!posId || !symbol) continue;
    bookedByPositionId.set(posId, {
      symbol,
      account: String(openRow.Account),
      units: Math.abs(Number(openRow.Qty ?? 0)),
    });
  }
  for (const item of existingOpenRefs) {
    const posId = etoroPositionIdFromOpenRef(item.ref);
    if (!posId) continue;
    openPositionIds.add(posId);
    const booked = item.symbol?.trim();
    if (booked && !openSymbolById.has(posId)) {
      openSymbolById.set(posId, booked);
    }
    const symbol = openSymbolById.get(posId);
    if (!symbol || bookedByPositionId.has(posId)) continue;
    const account =
      copyBook && item.accountId === copyBook.accountId
        ? copyBook.name
        : accountName;
    bookedByPositionId.set(posId, {
      symbol,
      account,
      units: Math.abs(Number(item.quantity ?? 0)),
    });
  }
  const orderBookings = etoroOrderBookingsFromCloses(
    enriched,
    bookedByPositionId,
  );

  for (const trade of enriched) {
    mapped.push(
      ...mapEtoroApiClosedTrade(
        trade,
        accountName,
        skipped,
        openPositionIds,
        openSymbolById,
        copyMapOptions,
        orderBookings,
      ),
    );
  }

  try {
    const cashRows = await fetchEtoroCashTransactions(keys, oldestWindow);
    for (const cash of cashRows) {
      const kind = classifyEtoroCashKind(cash.type);
      if (!kind) continue;
      const amount = Number(cash.amount ?? 0);
      const bookedOn = cash.date ?? cash.timestamp ?? "";
      if (kind === "dividend") {
        const mappedDiv = mapEtoroApiDividend(
          {
            positionId: cash.transactionId,
            bookedOn,
            amount: Math.abs(amount),
            name: cash.description,
            currency: cash.currency,
          },
          accountName,
          skipped,
        );
        if (mappedDiv) mapped.push(mappedDiv);
        continue;
      }
      const move = mapEtoroApiCashMove(
        {
          id: cash.transactionId,
          bookedOn,
          amount,
          kind: amount < 0 ? "withdrawal" : kind,
          details: cash.description,
          currency: cash.currency,
        },
        accountName,
      );
      if (move) mapped.push(move);
    }
  } catch (err) {
    const code = err instanceof Error ? err.message : "";
    if (code !== "ETORO_HTTP_404") {
      logger.warn("etoro_connect.cash_skipped", { code, runId });
    }
  }

  const copyName = copyBook?.name ?? null;
  const ownRows = copyName
    ? mapped.filter((item) => item.Account !== copyName)
    : mapped;
  const copyRows = copyName
    ? mapped.filter((item) => item.Account === copyName)
    : [];
  const persistedOwn = await persistBrokerRows({
    userId,
    accountId: row.accountId,
    rows: ownRows,
  });
  const persistedCopy =
    copyBook && copyRows.length > 0
      ? await persistBrokerRows({
          userId,
          accountId: copyBook.accountId,
          rows: copyRows,
          pendingSymbols: persistedOwn.openedSymbols,
        })
      : { imported: 0, skippedExisting: 0, skippedFxMissing: 0, sample: null };
  const persisted = {
    imported: persistedOwn.imported + persistedCopy.imported,
    skippedExisting:
      persistedOwn.skippedExisting + persistedCopy.skippedExisting,
    sample: persistedOwn.sample ?? persistedCopy.sample,
  };

  await withHouseholdLedgerWrite(scope, async (db) => {
    await rebuildAllHoldingsWithDb(db, userId);
  });
  const cash = await snapshotEtoroCashQuietly({
    userId,
    connectionId,
    depotAccountId: row.accountId,
    keys,
    deadlineMs,
  });

  await withHouseholdLedgerWrite(scope, async (db) => {
    await rebuildAllHoldingsWithDb(db, userId);
  });

  const openQtyGap = await computeOpenQtyGap(
    userId,
    row.accountId,
    breakdown,
    catalog,
  );
  const partial = history.partial || Date.now() >= deadlineMs;
  const nextCursor = etoroHistoryCursorAfterFetch({
    todayIso: todayIso(),
    previousCursor: row.historyCursorMinDate,
    plannedWindows: windows,
    completedOldest: history.completedOldest,
  });
  const imported = persisted.imported + cash.updated;
  await stampSync(userId, connectionId, {
    partial,
    imported,
    skipped,
    openQtyGap,
    cursor: nextCursor,
    error: partial ? ETORO_CONNECT_PARTIAL_CODE : null,
    runId,
    started,
  });
  await revalidateFleetBridgeCachesForActorAndOwner(userId, userId);
  logger.info("etoro_connect.sync", {
    runId,
    imported,
    skippedExisting: persisted.skippedExisting,
    skippedCfd: skipped.cfd,
    skippedLeverage: skipped.leverage,
    skippedCopy: skipped.copy,
    skippedUnmapped: skipped.unmapped,
    cashAccounts: cash.updated,
    cashSkipReason: cash.skipReason,
    partial,
  });
  return {
    imported,
    skippedExisting: persisted.skippedExisting,
    skippedCfd: skipped.cfd,
    skippedLeverage: skipped.leverage,
    skippedCopy: skipped.copy,
    skippedUnmapped: skipped.unmapped,
    cashAccounts: cash.updated,
    importedSample: persisted.sample,
    cashSkipReason: cash.skipReason,
    partial,
    openQtyGap,
  };
}

async function snapshotEtoroCashQuietly(input: {
  userId: string;
  connectionId: string;
  depotAccountId: string;
  keys: Parameters<typeof syncEtoroCashAccounts>[0]["keys"];
  deadlineMs?: number;
}): Promise<{
  updated: number;
  created: number;
  skipReason: "scope" | "empty" | "error" | "unsupported" | null;
}> {
  try {
    const cash = await syncEtoroCashAccounts(input);
    let crypto: Awaited<ReturnType<typeof syncEtoroCryptoWallets>>;
    try {
      crypto = await syncEtoroCryptoWallets({
        ...input,
        pendingSymbols: cash.openedSymbols,
      });
    } catch (err) {
      if (err instanceof EntitlementError) throw err;
      const code = err instanceof Error ? err.message : "";
      logger.warn("etoro_connect.crypto_skipped", { code });
      crypto = { updated: 0, created: 0, skipReason: "error" };
    }
    const updated = cash.updated + crypto.updated;
    const created = cash.created + crypto.created;
    return {
      updated,
      created,
      skipReason:
        updated > 0 || created > 0
          ? null
          : (cash.skipReason ?? crypto.skipReason),
    };
  } catch (err) {
    if (err instanceof EntitlementError) throw err;
    const code = err instanceof Error ? err.message : "";
    logger.warn("etoro_connect.cash_skipped", { code });
    return { updated: 0, created: 0, skipReason: "error" };
  }
}

async function computeOpenQtyGap(
  userId: string,
  accountId: string,
  breakdown: EtoroInstrumentBreakdown | null,
  catalog?: Map<number, EtoroInstrumentMeta>,
): Promise<boolean> {
  const vendorQty = ingestibleOpenQty(breakdown, catalog);
  if (vendorQty <= 0) return false;
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  const bookQty = await withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({ qty: holdings.quantity })
      .from(holdings)
      .where(
        and(eq(holdings.userId, userId), eq(holdings.accountId, accountId)),
      );
    return rows.reduce((sum, r) => sum + Math.abs(Number(r.qty ?? 0)), 0);
  });
  return vendorQty > bookQty + 1e-6;
}

async function stampSync(
  userId: string,
  connectionId: string,
  input: {
    partial: boolean;
    imported: number;
    skipped: ReturnType<typeof emptyEtoroSkipCounts>;
    openQtyGap: boolean;
    cursor: string | null;
    error: string | null;
    runId: string;
    started: number;
  },
): Promise<void> {
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  const now = new Date();
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(etoroConnectConnections)
      .set({
        status: input.error && !input.partial ? "error" : "active",
        lastError:
          input.error ?? (input.partial ? ETORO_CONNECT_PARTIAL_CODE : null),
        lastSyncedAt: now,
        lastImported: input.imported,
        lastSkipCfd: input.skipped.cfd,
        lastSkipCopy: input.skipped.copy,
        lastSkipLeverage: input.skipped.leverage,
        lastSkipUnmapped: input.skipped.unmapped,
        openQtyGap: input.openQtyGap,
        historyCursorMinDate: input.cursor,
        lastSyncRunId: input.runId,
        lastSyncDurationMs: Date.now() - input.started,
        syncLeaseToken: null,
        syncLeaseUntil: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(etoroConnectConnections.id, connectionId),
          eq(etoroConnectConnections.userId, userId),
        ),
      );
  });
}

function syncLeaseTtlMs(): number {
  return etoroConnectSyncBudgetMs() + 45_000;
}

async function tryAcquireSyncLease(
  userId: string,
  connectionId: string,
  runId: string,
  ttlMs: number,
): Promise<boolean> {
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  const now = new Date();
  const until = new Date(now.getTime() + ttlMs);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const [row] = await db
      .update(etoroConnectConnections)
      .set({
        syncLeaseToken: runId,
        syncLeaseUntil: until,
        updatedAt: now,
      })
      .where(
        and(
          eq(etoroConnectConnections.id, connectionId),
          eq(etoroConnectConnections.userId, userId),
          or(
            isNull(etoroConnectConnections.syncLeaseUntil),
            lt(etoroConnectConnections.syncLeaseUntil, now),
          ),
        ),
      )
      .returning({ id: etoroConnectConnections.id });
    return Boolean(row);
  });
}

async function releaseSyncLease(
  userId: string,
  connectionId: string,
  runId: string,
): Promise<void> {
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  const now = new Date();
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(etoroConnectConnections)
      .set({
        syncLeaseToken: null,
        syncLeaseUntil: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(etoroConnectConnections.id, connectionId),
          eq(etoroConnectConnections.userId, userId),
          eq(etoroConnectConnections.syncLeaseToken, runId),
        ),
      );
  });
}

const syncInFlight = new Map<string, Promise<EtoroConnectSyncResult>>();

export async function syncEtoroConnection(
  userId: string,
  connectionId: string,
  options?: EtoroConnectSyncOptions,
): Promise<EtoroConnectSyncResult> {
  if (await demoOwnerSkipsVendor(userId)) {
    return {
      imported: 0,
      skippedExisting: 0,
      skippedCfd: 0,
      skippedLeverage: 0,
      skippedCopy: 0,
      skippedUnmapped: 0,
      cashAccounts: 0,
      cashSkipReason: null,
      partial: false,
      openQtyGap: false,
    };
  }
  const existing = syncInFlight.get(connectionId);
  if (existing) return existing;

  const runId = randomUUID();
  const run = (async () => {
    const acquired = await tryAcquireSyncLease(
      userId,
      connectionId,
      runId,
      syncLeaseTtlMs(),
    );
    if (!acquired) throw new Error("SYNC_IN_PROGRESS");
    try {
      return await syncEtoroHistory(userId, connectionId, runId, options);
    } finally {
      await releaseSyncLease(userId, connectionId, runId);
    }
  })().finally(() => {
    syncInFlight.delete(connectionId);
  });
  syncInFlight.set(connectionId, run);
  return run;
}
