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
import { rebuildAllHoldingsWithDb } from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import { isFxRateMissingError } from "@/lib/captain/fx/fx-shared";
import { syncIbkrCashAccounts } from "@/lib/captain/ibkr-connect/ibkr-connect-cash";
import {
  ibkrConnectSyncBudgetMs,
  isIbkrConnectSyncEnabled,
} from "@/lib/captain/ibkr-connect/ibkr-connect-enabled";
import { mapIbkrConnectError } from "@/lib/captain/ibkr-connect/ibkr-connect-error-shared";
import {
  ibkrHistoryWindow,
  ingestibleIbkrOpenQty,
  mapIbkrFlexStatement,
  parseIbkrFlexStatementXml,
} from "@/lib/captain/ibkr-connect/ibkr-connect-ingest-shared";
import { loadIbkrConnectSecrets } from "@/lib/captain/ibkr-connect/ibkr-connect-service";
import {
  IBKR_CONNECT_PARTIAL_CODE,
  type IbkrConnectSyncResult,
} from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import { fetchIbkrFlexStatement } from "@/lib/captain/ibkr-connect/ibkr-flex-client";
import {
  buildImportHashFields,
  mapTransactionType,
} from "@/lib/captain/import/import-parser-shared";
import { brokerRowsThatCanOpenHoldings } from "@/lib/captain/import/import-symbol-quota-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import { isIbkrImportExternalRef } from "@/lib/captain/import/parsers/ibkr-identity-shared";
import { toDecimalString } from "@/lib/captain/reports/logbook-form-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import { resolveTransactionBaseAmounts } from "@/lib/captain/reports/transaction-fx-shared";
import { withServiceDb } from "@/lib/db";
import {
  accounts,
  holdings,
  ibkrConnectConnections,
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

export async function listIbkrConnectForCron(
  limit = 40,
): Promise<Array<{ userId: string; connectionId: string }>> {
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isIbkrConnectSyncEnabled()) return [];
  return withServiceDb(async (db) => {
    const now = new Date();
    const rows = await db
      .select({
        userId: ibkrConnectConnections.userId,
        id: ibkrConnectConnections.id,
      })
      .from(ibkrConnectConnections)
      .where(
        and(
          inArray(ibkrConnectConnections.status, ["active", "error"]),
          or(
            isNull(ibkrConnectConnections.syncLeaseUntil),
            lt(ibkrConnectConnections.syncLeaseUntil, now),
          ),
          notDemoUserSql(sql`${ibkrConnectConnections.userId}`),
        ),
      )
      .orderBy(
        sql`case when ${ibkrConnectConnections.status} = 'error' then 1 else 0 end`,
        asc(ibkrConnectConnections.lastSyncedAt),
      )
      .limit(limit);
    return rows.map((r) => ({ userId: r.userId, connectionId: r.id }));
  });
}

export async function markIbkrConnectSyncError(
  actorUserId: string,
  connectionId: string,
  message: string,
): Promise<void> {
  const { row } = await loadIbkrConnectSecrets(actorUserId, connectionId);
  const scope = await resolveHouseholdLedgerScope(
    actorUserId,
    householdPersonWriteFilter(row.userId),
  );
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(ibkrConnectConnections)
      .set({
        status: "error",
        lastError: mapIbkrConnectError(message).code,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(ibkrConnectConnections.id, connectionId),
          eq(ibkrConnectConnections.userId, row.userId),
        ),
      );
  });
}

async function persistBrokerRows(input: {
  userId: string;
  accountId: string;
  rows: BrokerTransactionRow[];
  pendingSymbols?: readonly string[];
}): Promise<{
  imported: number;
  skippedExisting: number;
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

  await withHouseholdLedgerWrite(scope, async (db) => {
    const existing = await db
      .select({ ref: transactions.externalRef })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, accountId),
          isNotNull(transactions.externalRef),
          sql`${transactions.externalRef} like 'ibkr:%'`,
        ),
      );
    const refs = new Set(
      existing.map((r) => r.ref).filter((r): r is string => Boolean(r)),
    );

    for (const row of rows) {
      const txType = mapTransactionType(String(row.Type));
      const ref = String(row["External Ref"] ?? "").trim();
      if (!txType || !isIbkrImportExternalRef(ref)) continue;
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
      const currency = String(row.Currency ?? "USD")
        .toUpperCase()
        .slice(0, 3);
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
      const vendorFx = Number(row["FX Rate"]);
      let resolved: Awaited<ReturnType<typeof resolveTransactionBaseAmounts>>;
      try {
        resolved = await resolveTransactionBaseAmounts({
          currency,
          transactionDate: date,
          amountNative: amount || (price != null ? qty * price : 0),
          fee,
          tax: 0,
          fxRate:
            Number.isFinite(vendorFx) && vendorFx > 0 ? vendorFx : undefined,
          getHistoricalFxRate,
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
    logger.warn("ibkr_connect.fx_missing", { skippedFxMissing });
  }
  return { imported, skippedExisting, sample, openedSymbols };
}

async function logbookQtyForDepot(
  userId: string,
  accountId: string,
): Promise<number> {
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({ quantity: holdings.quantity, symbol: holdings.symbol })
      .from(holdings)
      .where(
        and(eq(holdings.userId, userId), eq(holdings.accountId, accountId)),
      );
    return rows.reduce((sum, row) => {
      if (row.symbol.trim().toUpperCase() === "CASH") return sum;
      return sum + Math.max(0, Number(row.quantity));
    }, 0);
  });
}

function syncLeaseTtlMs(): number {
  return ibkrConnectSyncBudgetMs() + 45_000;
}

async function tryAcquireSyncLease(
  actorUserId: string,
  ownerUserId: string,
  connectionId: string,
  runId: string,
  ttlMs: number,
): Promise<boolean> {
  const scope = await resolveHouseholdLedgerScope(
    actorUserId,
    householdPersonWriteFilter(ownerUserId),
  );
  const now = new Date();
  const until = new Date(now.getTime() + ttlMs);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const [leased] = await db
      .update(ibkrConnectConnections)
      .set({
        syncLeaseToken: runId,
        syncLeaseUntil: until,
        updatedAt: now,
      })
      .where(
        and(
          eq(ibkrConnectConnections.id, connectionId),
          eq(ibkrConnectConnections.userId, ownerUserId),
          or(
            isNull(ibkrConnectConnections.syncLeaseUntil),
            lt(ibkrConnectConnections.syncLeaseUntil, now),
          ),
        ),
      )
      .returning({ id: ibkrConnectConnections.id });
    return Boolean(leased);
  });
}

async function releaseSyncLease(
  actorUserId: string,
  ownerUserId: string,
  connectionId: string,
  runId: string,
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(
    actorUserId,
    householdPersonWriteFilter(ownerUserId),
  );
  const now = new Date();
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(ibkrConnectConnections)
      .set({
        syncLeaseToken: null,
        syncLeaseUntil: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(ibkrConnectConnections.id, connectionId),
          eq(ibkrConnectConnections.userId, ownerUserId),
          eq(ibkrConnectConnections.syncLeaseToken, runId),
        ),
      );
  });
}

const syncInFlight = new Map<string, Promise<IbkrConnectSyncResult>>();

export async function syncIbkrConnection(
  actorUserId: string,
  connectionId: string,
): Promise<IbkrConnectSyncResult> {
  if (await demoOwnerSkipsVendor(actorUserId)) {
    return {
      imported: 0,
      skippedExisting: 0,
      skippedOptions: 0,
      skippedFutures: 0,
      skippedShorts: 0,
      skippedUnmapped: 0,
      cashAccounts: 0,
      partial: false,
      openQtyGap: false,
    };
  }
  const existing = syncInFlight.get(connectionId);
  if (existing) return existing;

  const loaded = await loadIbkrConnectSecrets(actorUserId, connectionId);
  const ownerUserId = loaded.row.userId;
  const runId = randomUUID();
  const run = (async () => {
    const acquired = await tryAcquireSyncLease(
      actorUserId,
      ownerUserId,
      connectionId,
      runId,
      syncLeaseTtlMs(),
    );
    if (!acquired) throw new Error("SYNC_IN_PROGRESS");
    try {
      return await syncIbkrHistory(ownerUserId, connectionId, runId, loaded);
    } finally {
      try {
        await releaseSyncLease(actorUserId, ownerUserId, connectionId, runId);
      } catch (err) {
        logger.warn("ibkr_connect.lease_release_failed", {
          err: err instanceof Error ? err.message : "error",
        });
      }
    }
  })().finally(() => {
    syncInFlight.delete(connectionId);
  });
  syncInFlight.set(connectionId, run);
  return run;
}

async function syncIbkrHistory(
  userId: string,
  connectionId: string,
  runId: string,
  loaded: {
    row: typeof ibkrConnectConnections.$inferSelect;
    token: string;
  },
): Promise<IbkrConnectSyncResult> {
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isIbkrConnectSyncEnabled()) throw new Error("CONNECT_DISABLED");
  const { row, token } = loaded;
  const started = Date.now();
  const budgetMs = ibkrConnectSyncBudgetMs();
  const deadline = started + budgetMs;
  const today = todayIso();
  let cursor = row.historyCursorMinDate
    ? String(row.historyCursorMinDate).slice(0, 10)
    : null;
  let imported = 0;
  let skippedExisting = 0;
  let skippedOptions = 0;
  let skippedFutures = 0;
  let skippedShorts = 0;
  let skippedUnmapped = 0;
  let cashAccounts = 0;
  let sample: { symbol: string; type: string } | null = null;
  let partial = false;
  let snapshotStatement = parseIbkrFlexStatementXml("<FlexQueryResponse/>");

  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  const [depot] = await withHouseholdLedgerDb(scope, async (db) =>
    db
      .select({ name: accounts.name })
      .from(accounts)
      .where(eq(accounts.id, row.accountId))
      .limit(1),
  );
  const accountName = depot?.name?.trim() || "Interactive Brokers";
  const latest = ibkrHistoryWindow({
    todayIso: today,
    cursorMinDate: null,
  });

  const pendingSymbols: string[] = [];
  async function ingestWindow(
    window: { fd: string; td: string; oldestIso: string },
    asSnapshot: boolean,
  ): Promise<void> {
    const xml = await fetchIbkrFlexStatement({
      token,
      queryId: row.queryId,
      fd: window.fd,
      td: window.td,
    });
    const statement = parseIbkrFlexStatementXml(xml);
    if (asSnapshot) snapshotStatement = statement;
    const mapped = mapIbkrFlexStatement({
      statement,
      accountName,
      linkedAccountId: row.ibkrAccountId,
    });
    const persisted = await persistBrokerRows({
      userId,
      accountId: row.accountId,
      rows: mapped.rows,
      pendingSymbols,
    });
    pendingSymbols.push(...persisted.openedSymbols);
    imported += persisted.imported;
    skippedExisting += persisted.skippedExisting;
    skippedOptions += mapped.skipped.options;
    skippedFutures += mapped.skipped.futures;
    skippedShorts += mapped.skipped.shorts;
    skippedUnmapped += mapped.skipped.unmapped;
    if (!sample) sample = persisted.sample;
  }

  if (latest) {
    await ingestWindow(latest, true);
    if (cursor == null) cursor = latest.oldestIso;
    if (Date.now() >= deadline) {
      partial = true;
    }
    while (Date.now() < deadline) {
      const window = ibkrHistoryWindow({
        todayIso: today,
        cursorMinDate: cursor,
      });
      if (!window || window.td === latest.td) break;
      try {
        await ingestWindow(window, false);
        cursor = window.oldestIso;
      } catch (err) {
        if (err instanceof EntitlementError) throw err;
        const code = err instanceof Error ? err.message : "SYNC_FAILED";
        logger.warn("ibkr_connect.sync_window_failed", { code, runId });
        partial = true;
        break;
      }
      if (Date.now() >= deadline) {
        partial = true;
        break;
      }
    }
  }

  try {
    const cash = await syncIbkrCashAccounts({
      userId,
      connectionId,
      depotAccountId: row.accountId,
      ibkrAccountId: row.ibkrAccountId,
      cashReport: snapshotStatement.cashReport,
    });
    cashAccounts = cash.updated;
  } catch (err) {
    logger.warn("ibkr_connect.cash_sync_failed", {
      runId,
      err: err instanceof Error ? err.message : "error",
    });
    partial = true;
  }

  await withHouseholdLedgerWrite(scope, async (db) => {
    await rebuildAllHoldingsWithDb(db, userId);
  });

  const vendorQty = ingestibleIbkrOpenQty(
    snapshotStatement.openPositions,
    row.ibkrAccountId,
  );
  const bookQty = await logbookQtyForDepot(userId, row.accountId);
  const openQtyGap = vendorQty > bookQty + 1e-6;

  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(ibkrConnectConnections)
      .set({
        status: "active",
        historyCursorMinDate: cursor,
        lastSyncedAt: new Date(),
        lastError: partial ? IBKR_CONNECT_PARTIAL_CODE : null,
        lastImported: imported,
        lastSkipOptions: skippedOptions,
        lastSkipFutures: skippedFutures,
        lastSkipShorts: skippedShorts,
        lastSkipUnmapped: skippedUnmapped,
        openQtyGap,
        lastSyncRunId: runId,
        lastSyncDurationMs: Date.now() - started,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(ibkrConnectConnections.id, connectionId),
          eq(ibkrConnectConnections.userId, userId),
        ),
      );
  });

  await revalidateFleetBridgeCachesForActorAndOwner(userId, userId);
  logger.info("ibkr_connect.synced", {
    runId,
    imported,
    partial,
    openQtyGap,
  });

  return {
    imported,
    skippedExisting,
    skippedOptions,
    skippedFutures,
    skippedShorts,
    skippedUnmapped,
    cashAccounts,
    importedSample: sample,
    partial,
    openQtyGap,
  };
}
