import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";
import { getWatchlistStockScansForSymbols } from "@/lib/captain/radar/watchlist-stock-scan";
import { withUserDb } from "@/lib/db";
import { momentumSignals, watchlist } from "@/lib/db/domain-schema";
import { assertPrimaryHouseholdQuota } from "@/lib/entitlements/enforce";

export type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

const EMPTY_ENRICHMENT = {
  momentumScore: null as number | null,
  momentumSignal: null as WatchlistRow["momentumSignal"],
  lastDeepScanAt: null as string | null,
  lastVerdict: null as WatchlistRow["lastVerdict"],
  lastHeadline: null as string | null,
  lastScanResult: null as WatchlistRow["lastScanResult"],
};

async function enrichWatchlistRows(
  userId: string,
  base: Array<{
    id: string;
    symbol: string;
    assetClass: string;
    notes: string | null;
    createdAt: string;
  }>,
): Promise<WatchlistRow[]> {
  if (base.length === 0) return [];

  const symbols = base.map((r) => r.symbol);
  const [scanMap, momentumRows] = await Promise.all([
    getWatchlistStockScansForSymbols(userId, symbols),
    withUserDb(userId, async (db) =>
      db
        .select({
          symbol: momentumSignals.symbol,
          compositeScore: momentumSignals.compositeScore,
          signal: momentumSignals.signal,
        })
        .from(momentumSignals)
        .where(
          and(
            eq(momentumSignals.userId, userId),
            inArray(momentumSignals.symbol, symbols),
          ),
        ),
    ),
  ]);

  const momentumBySymbol = new Map<
    string,
    { score: number | null; signal: WatchlistRow["momentumSignal"] }
  >();
  for (const row of momentumRows) {
    const key = row.symbol.toUpperCase();
    const signal =
      row.signal === "strong" ||
      row.signal === "neutral" ||
      row.signal === "weak"
        ? row.signal
        : null;
    const existing = momentumBySymbol.get(key);
    const score = num(row.compositeScore);
    // Prefer strongest scored row if multiple asset classes share a ticker.
    if (
      !existing ||
      (score != null && (existing.score == null || score > existing.score))
    ) {
      momentumBySymbol.set(key, { score, signal });
    }
  }

  return base.map((row) => {
    const key = row.symbol.toUpperCase();
    const mom = momentumBySymbol.get(key);
    const scan = scanMap.get(key);
    return {
      ...row,
      momentumScore: mom?.score ?? null,
      momentumSignal: mom?.signal ?? null,
      lastDeepScanAt: scan?.scannedAt ?? null,
      lastVerdict: scan?.result.verdict ?? null,
      lastHeadline: scan?.result.headline ?? null,
      lastScanResult: scan?.result ?? null,
    };
  });
}

export async function getWatchlistRows(
  userId: string,
): Promise<WatchlistRow[]> {
  const base = await withUserDb(userId, async (db) => {
    const rows = await db
      .select({
        id: watchlist.id,
        symbol: watchlist.symbol,
        assetClass: watchlist.assetClass,
        notes: watchlist.notes,
        createdAt: watchlist.createdAt,
      })
      .from(watchlist)
      .where(eq(watchlist.userId, userId))
      .orderBy(asc(watchlist.symbol));

    return rows.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      assetClass: String(row.assetClass),
      notes: row.notes,
      createdAt: row.createdAt.toISOString(),
    }));
  });

  return enrichWatchlistRows(userId, base);
}

export async function addWatchlistItem(
  userId: string,
  input: { symbol: string; assetClass: string; notes?: string | null },
): Promise<WatchlistRow> {
  const symbol = input.symbol.trim().toUpperCase();

  const currentCount = await withUserDb(userId, async (db) => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(watchlist)
      .where(eq(watchlist.userId, userId));
    return row?.count ?? 0;
  });

  const [existing] = await withUserDb(userId, async (db) =>
    db
      .select({ id: watchlist.id })
      .from(watchlist)
      .where(and(eq(watchlist.userId, userId), eq(watchlist.symbol, symbol)))
      .limit(1),
  );

  if (!existing) {
    // Pre-action count + 1 new item; limit is inclusive.
    await assertPrimaryHouseholdQuota(
      userId,
      "max_watchlist_items",
      currentCount,
      1,
    );
  }

  const base = await withUserDb(userId, async (db) => {
    const [row] = await db
      .insert(watchlist)
      .values({
        userId,
        symbol,
        assetClass: input.assetClass as "bitcoin",
        notes: input.notes?.trim() || null,
      })
      .onConflictDoUpdate({
        target: [watchlist.userId, watchlist.symbol],
        set: {
          assetClass: input.assetClass as "bitcoin",
          notes: input.notes?.trim() || null,
        },
      })
      .returning({
        id: watchlist.id,
        symbol: watchlist.symbol,
        assetClass: watchlist.assetClass,
        notes: watchlist.notes,
        createdAt: watchlist.createdAt,
      });

    return {
      id: row.id,
      symbol: row.symbol,
      assetClass: String(row.assetClass),
      notes: row.notes,
      createdAt: row.createdAt.toISOString(),
    };
  });

  const [enriched] = await enrichWatchlistRows(userId, [base]);
  return enriched ?? { ...base, ...EMPTY_ENRICHMENT };
}

export async function removeWatchlistItem(
  userId: string,
  itemId: string,
): Promise<boolean> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .delete(watchlist)
      .where(and(eq(watchlist.id, itemId), eq(watchlist.userId, userId)))
      .returning({ id: watchlist.id });
    return row != null;
  });
}
