import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import {
  COIN_PRICE_ASSET_CLASS,
  shouldPurgeSharedCoinRow,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { PRICE_CACHE_E2E_SOURCE } from "@/lib/captain/pricing/price-cache-source-shared";
import { withOwnerDb } from "@/lib/db";
import { priceCache } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export type E2ePriceCacheStubStats = {
  count: number;
  latestFetchedAt: string | null;
};

/** Count global price_cache rows written by E2E quote stubs. */
export async function countE2ePriceCacheStubs(): Promise<E2ePriceCacheStubStats> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        count: sql<number>`count(*)::int`,
        latest: sql<Date | null>`max(${priceCache.fetchedAt})`,
      })
      .from(priceCache)
      .where(eq(priceCache.source, PRICE_CACHE_E2E_SOURCE));

    const latest = row?.latest;
    return {
      count: row?.count ?? 0,
      latestFetchedAt:
        latest instanceof Date
          ? latest.toISOString()
          : latest
            ? new Date(latest).toISOString()
            : null,
    };
  });
}

/**
 * Delete all global price_cache rows with source = e2e_stub.
 * Safe for shared SaaS DBs — only removes Playwright fixture pollution.
 */
export async function deleteE2ePriceCacheStubs(): Promise<{ deleted: number }> {
  return withOwnerDb(async (db) => {
    const removed = await db
      .delete(priceCache)
      .where(eq(priceCache.source, PRICE_CACHE_E2E_SOURCE))
      .returning({
        symbol: priceCache.symbol,
        assetClass: priceCache.assetClass,
      });
    const deleted = removed.length;
    logger.info("pricing.price_cache.e2e_stubs_deleted", { deleted });
    return { deleted };
  });
}

/**
 * S0 cleanup (runs after the scheduled shared refresh): delete shared coin
 * rows that no allowlist id backs, or whose provenance tag names a different
 * id. Such rows can only come from a household's own CoinGecko id written
 * before shared writes were limited to the allowlist. price_cache is a cache:
 * a deleted row is recomputed by the next refresh if anything still prices it
 * through the allowlist. Returns the number of rows deleted.
 */
export async function purgeUnverifiedSharedCoinCacheRows(): Promise<number> {
  return withOwnerDb(async (db) => {
    const rows = await db
      .select({ symbol: priceCache.symbol, source: priceCache.source })
      .from(priceCache)
      .where(
        and(
          eq(priceCache.assetClass, COIN_PRICE_ASSET_CLASS),
          sql`lower(${priceCache.source}) like 'coingecko%'`,
        ),
      );
    const purge = rows.filter(shouldPurgeSharedCoinRow);
    if (!purge.length) return 0;
    const symbols = [...new Set(purge.map((r) => r.symbol))];
    const sources = [...new Set(purge.map((r) => r.source))];
    // Match symbol AND the bad source, so a row the refresh just rewrote with
    // the verified tag is left alone.
    const removed = await db
      .delete(priceCache)
      .where(
        and(
          eq(priceCache.assetClass, COIN_PRICE_ASSET_CLASS),
          inArray(priceCache.symbol, symbols),
          inArray(priceCache.source, sources),
        ),
      )
      .returning({ symbol: priceCache.symbol });
    logger.info("pricing.price_cache.unverified_coin_rows_deleted", {
      deleted: removed.length,
      symbols,
    });
    return removed.length;
  });
}
