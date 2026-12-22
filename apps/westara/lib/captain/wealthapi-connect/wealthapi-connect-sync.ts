import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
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
import { toDecimalString } from "@/lib/captain/reports/logbook-form-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import { resolveTransactionBaseAmounts } from "@/lib/captain/reports/transaction-fx-shared";
import {
  listWealthApiAccounts,
  listWealthApiBookings,
  listWealthApiInvestments,
} from "@/lib/captain/wealthapi-connect/wealthapi-client";
import { syncWealthapiCashAccounts } from "@/lib/captain/wealthapi-connect/wealthapi-connect-cash";
import {
  isWealthapiConnectSyncEnabled,
  wealthapiConnectSyncBudgetMs,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-enabled";
import { mapWealthapiConnectError } from "@/lib/captain/wealthapi-connect/wealthapi-connect-error-shared";
import {
  isWealthapiImportExternalRef,
  mapWealthapiBooking,
  type WealthapiBookingLike,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-ingest-shared";
import { loadWealthapiAccessToken } from "@/lib/captain/wealthapi-connect/wealthapi-connect-service";
import {
  WEALTHAPI_CONNECT_PARTIAL_CODE,
  type WealthapiConnectSyncResult,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { type CaptainDb, withServiceDb } from "@/lib/db";
import {
  holdings,
  transactions,
  wealthapiConnectConnections,
} from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import { demoOwnerSkipsVendor } from "@/lib/demo/demo-vendor-guard";
import { notDemoUserSql } from "@/lib/demo/not-demo-tenant-sql";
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

export async function listWealthapiConnectForCron(
  limit = 40,
): Promise<Array<{ userId: string; connectionId: string }>> {
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isWealthapiConnectSyncEnabled()) return [];
  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        userId: wealthapiConnectConnections.userId,
        id: wealthapiConnectConnections.id,
      })
      .from(wealthapiConnectConnections)
      .where(
        and(
          inArray(wealthapiConnectConnections.status, ["active", "error"]),
          notDemoUserSql(sql`${wealthapiConnectConnections.userId}`),
        ),
      )
      .orderBy(
        sql`case when ${wealthapiConnectConnections.status} = 'error' then 1 else 0 end`,
        asc(wealthapiConnectConnections.lastSyncedAt),
      )
      .limit(limit);
    return rows.map((r) => ({ userId: r.userId, connectionId: r.id }));
  });
}

export async function markWealthapiConnectSyncError(
  userId: string,
  connectionId: string,
  message: string,
): Promise<void> {
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  const code = mapWealthapiConnectError(message).code;
  // Vendor throttling is transient: keep the connection status, record the code.
  const rateLimited = code === "WEALTHAPI_RATE_LIMITED";
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(wealthapiConnectConnections)
      .set({
        ...(rateLimited ? {} : { status: "error" as const }),
        lastError: code,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(wealthapiConnectConnections.id, connectionId),
          eq(wealthapiConnectConnections.userId, userId),
        ),
      );
  });
}

function brokerRowCurrency(row: BrokerTransactionRow): string {
  return String(row.Currency ?? "EUR")
    .toUpperCase()
    .slice(0, 3);
}

async function loadWealthapiExternalRefs(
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
        sql`${transactions.externalRef} like 'wealthapi:%'`,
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
}): Promise<{
  imported: number;
  skippedExisting: number;
  skippedFxMissing: number;
  sample: { symbol: string; type: string } | null;
}> {
  const { userId, accountId, rows } = input;
  await assertSymbolQuotaForSymbols(
    userId,
    brokerRowsThatCanOpenHoldings(rows),
  );
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);
  let imported = 0;
  let skippedExisting = 0;
  let skippedFxMissing = 0;
  let sample: { symbol: string; type: string } | null = null;

  const knownRefs = await withHouseholdLedgerDb(scope, (db) =>
    loadWealthapiExternalRefs(db, userId, accountId),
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
    const refs = await loadWealthapiExternalRefs(db, userId, accountId);

    for (const row of rows) {
      const txType = mapTransactionType(String(row.Type));
      const ref = String(row["External Ref"] ?? "").trim();
      if (!txType || !isWealthapiImportExternalRef(ref)) continue;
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
      const tax = Math.abs(Number(row.Tax ?? 0));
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
          tax,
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
            tax: decimalOrZero(tax),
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
        if (!sample) sample = { symbol: String(row.Symbol), type: txType };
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
    logger.warn("wealthapi_connect.fx_missing", { skippedFxMissing });
  }
  return { imported, skippedExisting, skippedFxMissing, sample };
}

export async function syncWealthapiConnection(
  userId: string,
  connectionId: string,
): Promise<WealthapiConnectSyncResult> {
  if (await demoOwnerSkipsVendor(userId)) {
    return {
      imported: 0,
      skippedExisting: 0,
      skippedUnmapped: 0,
      cashAccounts: 0,
      partial: false,
      openQtyGap: false,
    };
  }
  await ensurePlatformRuntimeSettingsLoaded();
  if (!isWealthapiConnectSyncEnabled()) throw new Error("CONNECT_DISABLED");
  const started = Date.now();
  const budget = wealthapiConnectSyncBudgetMs();
  const runId = randomUUID();
  const filter = householdPersonWriteFilter(userId);
  const scope = await resolveHouseholdLedgerScope(userId, filter);

  const row = await withHouseholdLedgerDb(scope, async (db) => {
    const [found] = await db
      .select()
      .from(wealthapiConnectConnections)
      .where(
        and(
          eq(wealthapiConnectConnections.id, connectionId),
          eq(wealthapiConnectConnections.userId, userId),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) throw new Error("CONNECTION_NOT_FOUND");
  if (row.status === "disconnected" || row.status === "pending") {
    throw new Error("CONNECTION_NOT_FOUND");
  }

  const tokens = await loadWealthapiAccessToken(userId, row.refreshEncrypted);
  const vendorAccounts = row.vendorBankConnectionId
    ? await listWealthApiAccounts({
        accessToken: tokens.accessToken,
        bankConnectionId: row.vendorBankConnectionId,
      })
    : [];
  const depotIds = vendorAccounts
    .filter((acct) => acct.type === "01_depot")
    .map((acct) => acct.id);
  const bookings: unknown[] = [];
  for (const depotId of depotIds) {
    const chunk = await listWealthApiBookings({
      accessToken: tokens.accessToken,
      accountId: depotId,
      minDate: row.historyCursorMinDate ?? undefined,
    });
    bookings.push(...chunk);
  }

  const mapped: BrokerTransactionRow[] = [];
  let skippedUnmapped = 0;
  for (const raw of bookings) {
    const result = mapWealthapiBooking({
      slug: row.bankSlug,
      row: raw as WealthapiBookingLike,
    });
    if ("skip" in result) {
      skippedUnmapped += 1;
      continue;
    }
    mapped.push(result.row);
  }

  const persisted = await persistBrokerRows({
    userId,
    accountId: row.accountId,
    rows: mapped,
  });

  let cashAccounts = 0;
  try {
    const cash = await syncWealthapiCashAccounts({
      userId,
      connectionId: row.id,
      depotAccountId: row.accountId,
      accessToken: tokens.accessToken,
      bankConnectionId: row.vendorBankConnectionId,
      brandLabel: row.brandLabel,
    });
    cashAccounts = cash.updated + cash.created;
  } catch (err) {
    logger.warn("wealthapi_connect.cash_failed", {
      message: err instanceof Error ? err.message : "error",
    });
  }

  await withHouseholdLedgerWrite(scope, async (db) => {
    await rebuildAllHoldingsWithDb(db, userId);
  });

  let openQtyGap = false;
  try {
    const investments: Array<{ numberOfLots: number }> = [];
    for (const depotId of depotIds) {
      investments.push(
        ...(await listWealthApiInvestments({
          accessToken: tokens.accessToken,
          depotId,
        })),
      );
    }
    const vendorQty = investments.reduce(
      (sum, inv) => sum + (inv.numberOfLots > 0 ? inv.numberOfLots : 0),
      0,
    );
    const bookQty = await withHouseholdLedgerDb(scope, async (db) => {
      const [h] = await db
        .select({
          qty: sql<string>`coalesce(sum(${holdings.quantity}::numeric), 0)`,
        })
        .from(holdings)
        .where(
          and(
            eq(holdings.userId, userId),
            eq(holdings.accountId, row.accountId),
          ),
        );
      return Number(h?.qty ?? 0);
    });
    openQtyGap = vendorQty > bookQty + 0.0001;
  } catch {
    /* diagnostic only — never invent a Buy */
  }

  await revalidateFleetBridgeCachesForActorAndOwner(userId, userId);

  const partial = Date.now() - started >= budget;
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(wealthapiConnectConnections)
      .set({
        status: "active",
        refreshEncrypted: tokens.refreshEncrypted,
        lastSyncedAt: new Date(),
        lastError: partial ? WEALTHAPI_CONNECT_PARTIAL_CODE : null,
        lastImported: persisted.imported,
        lastSkipUnmapped: skippedUnmapped,
        openQtyGap,
        lastSyncRunId: runId,
        lastSyncDurationMs: Date.now() - started,
        updatedAt: new Date(),
      })
      .where(eq(wealthapiConnectConnections.id, row.id));
  });

  return {
    imported: persisted.imported,
    skippedExisting: persisted.skippedExisting,
    skippedUnmapped,
    cashAccounts,
    importedSample: persisted.sample,
    partial,
    openQtyGap,
  };
}
