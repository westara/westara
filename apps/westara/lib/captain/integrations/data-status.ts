import "server-only";

import { and, desc, eq, ne } from "drizzle-orm";

import { isFallbackFxRow } from "@/lib/captain/fx/fx-service";
import {
  type DataStatusSnapshot,
  toBankStatusInputs,
} from "@/lib/captain/integrations/data-status-shared";
import { withServiceDb } from "@/lib/db";
import {
  btcWatchConnections,
  fxRates,
  priceCache,
} from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";

const FX_SCAN_LIMIT = 200;

function iso(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

/**
 * Datenstand inputs: timestamps and status codes only. No ids, hosts,
 * provider or bank names, IBANs, counts or error text leave this function.
 * Price and FX tables are global (no tenant data); chain rows follow the same
 * household ledger scope as the Bitcoin BTC watch service.
 */
export async function loadDataStatusSnapshot(input: {
  userId: string;
  bankConnections: readonly { status: string; lastSyncedAt: string | null }[];
}): Promise<DataStatusSnapshot> {
  const [globals, chain] = await Promise.all([
    withServiceDb(async (db) => {
      const [equities] = await db
        .select({ fetchedAt: priceCache.fetchedAt })
        .from(priceCache)
        .where(ne(priceCache.assetClass, "bitcoin"))
        .orderBy(desc(priceCache.fetchedAt))
        .limit(1);
      const [bitcoin] = await db
        .select({ fetchedAt: priceCache.fetchedAt })
        .from(priceCache)
        .where(eq(priceCache.assetClass, "bitcoin"))
        .orderBy(desc(priceCache.fetchedAt))
        .limit(1);
      const fxRows = await db
        .select({
          fromCurrency: fxRates.fromCurrency,
          toCurrency: fxRates.toCurrency,
          rate: fxRates.rate,
          source: fxRates.source,
          asOfDate: fxRates.asOfDate,
          fetchedAt: fxRates.fetchedAt,
        })
        .from(fxRates)
        .orderBy(desc(fxRates.fetchedAt))
        .limit(FX_SCAN_LIMIT);
      const trusted = fxRows.find(
        (row) =>
          !isFallbackFxRow({
            fromCurrency: row.fromCurrency,
            toCurrency: row.toCurrency,
            rate: Number(row.rate),
            source: row.source,
          }),
      );
      return {
        equitiesFetchedAt: equities?.fetchedAt ? iso(equities.fetchedAt) : null,
        bitcoinFetchedAt: bitcoin?.fetchedAt ? iso(bitcoin.fetchedAt) : null,
        fx: trusted
          ? { fetchedAt: iso(trusted.fetchedAt), asOfDate: trusted.asOfDate }
          : null,
      };
    }),
    loadChainInputs(input.userId),
  ]);

  return {
    ...globals,
    chain,
    bank: toBankStatusInputs(input.bankConnections),
  };
}

async function loadChainInputs(userId: string) {
  const scope = await resolveHouseholdLedgerScope(userId);
  if (scope.filterUserIds.length === 0) return [];
  const rows = await withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        status: btcWatchConnections.status,
        lastSuccessSyncedAt: btcWatchConnections.lastSuccessSyncedAt,
      })
      .from(btcWatchConnections)
      .where(
        and(
          ledgerUserIdPredicate(
            btcWatchConnections.userId,
            scope.filterUserIds,
          ),
        ),
      ),
  );
  return rows.map((row) => ({
    status: row.status,
    lastSuccessSyncedAt: row.lastSuccessSyncedAt
      ? iso(row.lastSuccessSyncedAt)
      : null,
  }));
}
