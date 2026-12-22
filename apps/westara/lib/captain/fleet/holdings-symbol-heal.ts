import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { rebuildHoldingForSymbol } from "@/lib/captain/fleet/holdings-projection";
import {
  buildWknSymbolRemap,
  planTransactionSymbolRepairsFromNames,
  type WknHealHoldingRef,
  type WknHealInstrumentRef,
  type WknHealTransactionRef,
} from "@/lib/captain/fleet/holdings-symbol-heal-shared";
import { cleanupOrphanWknInstrumentsWithDb } from "@/lib/captain/pricing/instrument-orphan-wkn";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";

import {
  holdings,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

async function loadWknHealContext(
  db: CaptainDb,
  userId: string,
): Promise<{
  instruments: WknHealInstrumentRef[];
  holdings: WknHealHoldingRef[];
  transactions: WknHealTransactionRef[];
}> {
  const [instrumentRows, holdingRows, txRows] = await Promise.all([
    db
      .select({
        symbol: userInstruments.symbol,
        name: userInstruments.name,
        wkn: userInstruments.wkn,
        pricingTicker: userInstruments.pricingTicker,
      })
      .from(userInstruments)
      .where(eq(userInstruments.userId, userId)),
    db
      .select({
        symbol: holdings.symbol,
        name: holdings.name,
        accountId: holdings.accountId,
        quantity: holdings.quantity,
      })
      .from(holdings)
      .where(eq(holdings.userId, userId)),
    db
      .select({
        symbol: transactions.symbol,
        name: transactions.name,
        accountId: transactions.accountId,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId)),
  ]);

  return {
    instruments: instrumentRows.map((row) => ({
      symbol: row.symbol,
      name: row.name,
      wkn: row.wkn,
      pricingTicker: row.pricingTicker,
    })),
    holdings: holdingRows.map((row) => ({
      symbol: row.symbol,
      name: row.name,
      accountId: row.accountId,
      quantity: Number(row.quantity),
    })),
    transactions: txRows.map((row) => ({
      symbol: row.symbol,
      name: row.name,
      accountId: row.accountId,
    })),
  };
}

export async function countPendingWknSymbolSplitsWithDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const context = await loadWknHealContext(db, userId);
  return buildWknSymbolRemap(context).size;
}

export async function countPendingTransactionSymbolRepairsWithDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const context = await loadWknHealContext(db, userId);
  return planTransactionSymbolRepairsFromNames(context).length;
}

/** Re-key logbook rows onto the instrument symbol that matches each security name. */
export async function healMismergedTransactionSymbolsWithDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const context = await loadWknHealContext(db, userId);
  const repairs = planTransactionSymbolRepairsFromNames(context);
  if (repairs.length === 0) return 0;

  const rebuildKeys = new Map<string, { accountId: string; symbol: string }>();

  for (const repair of repairs) {
    const txRows = await db
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        name: transactions.name,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.symbol, repair.fromSymbol),
        ),
      );

    const ids = txRows
      .filter((row) => row.name?.trim() === repair.name)
      .map((row) => row.id);
    if (ids.length === 0) continue;

    await db
      .update(transactions)
      .set({ symbol: repair.targetSymbol, updatedAt: new Date() })
      .where(
        and(eq(transactions.userId, userId), inArray(transactions.id, ids)),
      );

    for (const row of txRows.filter((r) => ids.includes(r.id))) {
      rebuildKeys.set(`${row.accountId}:${repair.fromSymbol}`, {
        accountId: row.accountId,
        symbol: repair.fromSymbol,
      });
      rebuildKeys.set(`${row.accountId}:${repair.targetSymbol}`, {
        accountId: row.accountId,
        symbol: repair.targetSymbol,
      });
    }
  }

  for (const key of rebuildKeys.values()) {
    await rebuildHoldingForSymbol(db, userId, key.accountId, key.symbol);
  }

  if (rebuildKeys.size > 0) {
    await applyCachedPricesInDb(db, userId);
  }

  return repairs.length;
}

/**
 * Merge logbook rows keyed by WKN into an existing fleet/logbook symbol when
 * identifiers or pricing tickers point at the same security (e.g. 722713 → MSTR).
 * Then drop orphan WKN user_instruments rows (merge IDs into the captain ticker).
 */
export async function healWknSymbolSplitsWithDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const context = await loadWknHealContext(db, userId);
  const remap = buildWknSymbolRemap(context);

  const rebuildKeys = new Map<string, { accountId: string; symbol: string }>();

  if (remap.size > 0) {
    const holdingRows = await db
      .select({
        accountId: holdings.accountId,
        symbol: holdings.symbol,
      })
      .from(holdings)
      .where(eq(holdings.userId, userId));

    for (const [fromSymbol, toSymbol] of remap) {
      const rows = await db
        .select({
          id: transactions.id,
          accountId: transactions.accountId,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.symbol, fromSymbol),
          ),
        );

      if (rows.length === 0) continue;

      await db
        .update(transactions)
        .set({ symbol: toSymbol, updatedAt: new Date() })
        .where(
          and(
            eq(transactions.userId, userId),
            inArray(
              transactions.id,
              rows.map((row) => row.id),
            ),
          ),
        );

      for (const row of rows) {
        rebuildKeys.set(`${row.accountId}:${fromSymbol}`, {
          accountId: row.accountId,
          symbol: fromSymbol,
        });
        rebuildKeys.set(`${row.accountId}:${toSymbol}`, {
          accountId: row.accountId,
          symbol: toSymbol,
        });
      }

      for (const holding of holdingRows) {
        if (holding.symbol.trim().toUpperCase() !== fromSymbol) continue;
        rebuildKeys.set(`${holding.accountId}:${fromSymbol}`, {
          accountId: holding.accountId,
          symbol: fromSymbol,
        });
        rebuildKeys.set(`${holding.accountId}:${toSymbol}`, {
          accountId: holding.accountId,
          symbol: toSymbol,
        });
      }
    }

    for (const key of rebuildKeys.values()) {
      await rebuildHoldingForSymbol(db, userId, key.accountId, key.symbol);
    }

    if (rebuildKeys.size > 0) {
      await applyCachedPricesInDb(db, userId);
    }
  }

  // Always attempt instrument cleanup — import may have remapped trades already
  // while leaving a WKN-shaped user_instruments row behind.
  const instrumentsCleaned = await cleanupOrphanWknInstrumentsWithDb(
    db,
    userId,
  );

  return remap.size + instrumentsCleaned;
}
