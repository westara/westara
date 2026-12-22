import "server-only";

import { eq } from "drizzle-orm";

import { fetchFinnhubFundamentals } from "@/lib/captain/fundamentals/finnhub-metrics-client";
import {
  assetClassSupportsFundamentals,
  buildFundamentalsSnapshot,
  type EquityFundamentalsSnapshot,
  emptyFundamentalsSnapshot,
  fundamentalsCacheKey,
  fundamentalsCacheTtlMs,
  hasAnyFundamentals,
  isFundamentalsCacheFresh,
  mergeFundamentalsSnapshots,
  missingFundamentalsMetrics,
  parseFundamentalsSource,
} from "@/lib/captain/fundamentals/fundamentals-shared";
import { fetchRoicFundamentals } from "@/lib/captain/fundamentals/roic-client";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { fundamentalsCache } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function dec(value: number | null): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  return value.toFixed(6);
}

function envRoicKey(): string | null {
  const v = process.env.ROIC_API_KEY?.trim();
  return v || null;
}

function rowToSnapshot(
  row: typeof fundamentalsCache.$inferSelect,
): EquityFundamentalsSnapshot {
  return buildFundamentalsSnapshot({
    symbol: row.symbol,
    peTtm: num(row.peTtm),
    roic: num(row.roic),
    revenueGrowthYoy: num(row.revenueGrowthYoy),
    netDebtToEbitda: num(row.netDebtToEbitda),
    dividendYield: num(row.dividendYield),
    asOf: row.asOf,
    source: parseFundamentalsSource(row.source),
    fetchedAt: row.fetchedAt,
  });
}

type CacheRead =
  | { kind: "miss" }
  | { kind: "empty" }
  | { kind: "hit"; snapshot: EquityFundamentalsSnapshot };

async function loadCacheRow(
  symbol: string,
): Promise<typeof fundamentalsCache.$inferSelect | null> {
  try {
    const rows = await withServiceDb((db) =>
      db
        .select()
        .from(fundamentalsCache)
        .where(eq(fundamentalsCache.symbol, symbol))
        .limit(1),
    );
    return rows[0] ?? null;
  } catch (err) {
    logger.warn("fundamentals.cache_read_failed", {
      symbol,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

async function readCache(symbol: string): Promise<CacheRead> {
  const row = await loadCacheRow(symbol);
  if (!row) return { kind: "miss" };

  const source = parseFundamentalsSource(row.source);
  const ttl = fundamentalsCacheTtlMs(source);
  if (!isFundamentalsCacheFresh(row.fetchedAt, Date.now(), ttl)) {
    return { kind: "miss" };
  }

  const snap = rowToSnapshot(row);
  if (source === "none" || !hasAnyFundamentals(snap)) {
    return { kind: "empty" };
  }
  return { kind: "hit", snapshot: snap };
}

/** Last positive metrics even if TTL expired — used when live vendors fail. */
async function readStalePositive(
  symbol: string,
): Promise<EquityFundamentalsSnapshot | null> {
  const row = await loadCacheRow(symbol);
  if (!row) return null;
  const source = parseFundamentalsSource(row.source);
  if (source === "none") return null;
  const snap = rowToSnapshot(row);
  return hasAnyFundamentals(snap) ? snap : null;
}

async function writeCache(snapshot: EquityFundamentalsSnapshot): Promise<void> {
  try {
    await withOwnerDb(async (db) => {
      await db
        .insert(fundamentalsCache)
        .values({
          symbol: snapshot.symbol,
          peTtm: dec(snapshot.peTtm),
          roic: dec(snapshot.roic),
          revenueGrowthYoy: dec(snapshot.revenueGrowthYoy),
          netDebtToEbitda: dec(snapshot.netDebtToEbitda),
          dividendYield: dec(snapshot.dividendYield),
          asOf: snapshot.asOf,
          source: snapshot.source,
          fetchedAt: new Date(snapshot.fetchedAt),
        })
        .onConflictDoUpdate({
          target: fundamentalsCache.symbol,
          set: {
            peTtm: dec(snapshot.peTtm),
            roic: dec(snapshot.roic),
            revenueGrowthYoy: dec(snapshot.revenueGrowthYoy),
            netDebtToEbitda: dec(snapshot.netDebtToEbitda),
            dividendYield: dec(snapshot.dividendYield),
            asOf: snapshot.asOf,
            source: snapshot.source,
            fetchedAt: new Date(snapshot.fetchedAt),
          },
        });
    });
  } catch (err) {
    logger.warn("fundamentals.cache_write_failed", {
      symbol: snapshot.symbol,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function tryRoic(
  cacheKey: string,
  pricingTicker: string | null | undefined,
): Promise<EquityFundamentalsSnapshot | null> {
  const roicKey = envRoicKey();
  if (!roicKey) return null;
  try {
    const fromRoic = await fetchRoicFundamentals(
      pricingTicker?.trim() || cacheKey,
      roicKey,
    );
    if (!fromRoic) return null;
    return { ...fromRoic, symbol: cacheKey };
  } catch (err) {
    if (err instanceof Error && err.message === "roic_rate_limit") {
      logger.warn("fundamentals.roic_rate_limit", { symbol: cacheKey });
    } else {
      logger.warn("fundamentals.roic_failed", {
        symbol: cacheKey,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return null;
  }
}

async function tryFinnhub(
  cacheKey: string,
  pricingTicker: string | null | undefined,
  userId?: string | null,
): Promise<EquityFundamentalsSnapshot | null> {
  const creds = await resolvePricingCredentials(userId);
  if (!creds.finnhubApiKey) return null;
  try {
    const fromFh = await fetchFinnhubFundamentals(
      cacheKey,
      creds.finnhubApiKey,
      pricingTicker,
    );
    if (!fromFh) return null;
    return { ...fromFh, symbol: cacheKey };
  } catch (err) {
    if (err instanceof Error && err.message === "finnhub_rate_limit") {
      logger.warn("fundamentals.finnhub_rate_limit", { symbol: cacheKey });
    } else {
      logger.warn("fundamentals.finnhub_failed", {
        symbol: cacheKey,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return null;
  }
}

/**
 * ROIC first; fill missing metrics (e.g. dividend yield) from Finnhub.
 * If ROIC fails entirely, Finnhub alone is used.
 */
async function fetchLive(
  cacheKey: string,
  pricingTicker: string | null | undefined,
  userId?: string | null,
): Promise<EquityFundamentalsSnapshot | null> {
  const fromRoic = await tryRoic(cacheKey, pricingTicker);
  const needsFill =
    !fromRoic || missingFundamentalsMetrics(fromRoic).length > 0;

  let fromFh: EquityFundamentalsSnapshot | null = null;
  if (needsFill) {
    fromFh = await tryFinnhub(cacheKey, pricingTicker, userId);
  }

  return mergeFundamentalsSnapshots(fromRoic, fromFh, { symbol: cacheKey });
}

/** In-process singleflight — concurrent position opens share one live fetch. */
const inflight = new Map<string, Promise<EquityFundamentalsSnapshot | null>>();

export type GetEquityFundamentalsMode = "cache" | "live";

/**
 * Thin equity fundamentals for Fleet position detail.
 *
 * - `cache` — DB only (fast path for GET /api/fleet/position; no vendors).
 * - `live` — cache hit or vendor waterfall + write (GET /api/fleet/fundamentals).
 *
 * Positive hits cached 24h; empty lookups cached 1h (`source: none`).
 */
export async function getEquityFundamentals(input: {
  symbol: string;
  assetClass: string;
  pricingTicker?: string | null;
  userId?: string | null;
  /**
   * `cache` — never call vendors (position sheet critical path).
   * `live` — refresh from ROIC/Finnhub when cache miss/stale (default).
   */
  mode?: GetEquityFundamentalsMode;
}): Promise<EquityFundamentalsSnapshot | null> {
  if (!assetClassSupportsFundamentals(input.assetClass)) {
    return null;
  }

  const cacheKey = fundamentalsCacheKey(input.symbol, input.pricingTicker);
  if (!cacheKey) return null;

  const mode = input.mode ?? "live";
  const cached = await readCache(cacheKey);
  if (cached.kind === "hit") return cached.snapshot;
  if (cached.kind === "empty") return null;

  // Fast path: serve last-known metrics if fresh TTL expired (no vendor wait).
  if (mode === "cache") {
    return readStalePositive(cacheKey);
  }

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const work = (async () => {
    const live = await fetchLive(cacheKey, input.pricingTicker, input.userId);
    if (live) {
      await writeCache(live);
      return live;
    }
    // Prefer stale positive over writing a negative that clobbers good history.
    const stale = await readStalePositive(cacheKey);
    if (stale) return stale;
    await writeCache(emptyFundamentalsSnapshot(cacheKey));
    return null;
  })().finally(() => {
    inflight.delete(cacheKey);
  });

  inflight.set(cacheKey, work);
  return work;
}
