import "server-only";

import {
  fundamentalsCacheTtlMs,
  isFundamentalsCacheFresh,
  parseFundamentalsSource,
} from "@/lib/captain/fundamentals/fundamentals-shared";
import {
  isPriceRefreshMarketActive,
  priceCacheHealthStaleMinutes,
} from "@/lib/captain/pricing/price-refresh-schedule-shared";
import { isPriceCacheFresh } from "@/lib/captain/pricing/price-ttl-shared";
import { pricingUserKeysAllowed } from "@/lib/captain/pricing/pricing-credentials";
import { getRecentCronRuns } from "@/lib/cron/cron-run-audit";
import { withServiceDb } from "@/lib/db";
import { fundamentalsCache, priceCache } from "@/lib/db/domain-schema";
import { isSaaS } from "@/lib/deployment/mode";
import {
  aggregateOpsPriceCacheSources,
  buildMarketDataTips,
  buildOpsFundamentalsProviderFlags,
  buildOpsMarketDataProviderFlags,
  defaultMarketDataWindow,
  dominantLiveCacheSource,
  isOpsPriceCacheTestStub,
  minutesSinceIso,
  OPS_MARKET_DATA_CONSOLE_LINKS,
  type OpsMarketDataCacheStats,
  type OpsMarketDataIntegrationReport,
  type OpsMarketDataSourceCount,
  parseOpsPriceCronRun,
  resolveOpsMarketDataReadiness,
} from "@/lib/ops/market-data-integration-shared";
import { readOpsXbtReferenceStatus } from "@/lib/ops/market-data-xbt";

function envConfigured(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function emptyCache(): OpsMarketDataCacheStats {
  return { totalSymbols: 0, freshCount: 0, staleCount: 0, testStubCount: 0 };
}

export async function buildOpsMarketDataIntegrationReport(): Promise<OpsMarketDataIntegrationReport> {
  const polygonConfigured = envConfigured("POLYGON_API_KEY");
  const finnhubConfigured = envConfigured("FINNHUB_API_KEY");
  const coingeckoConfigured = envConfigured("COINGECKO_API_KEY");
  const alphaVantageConfigured = envConfigured("ALPHA_VANTAGE_API_KEY");
  const roicConfigured = envConfigured("ROIC_API_KEY");

  // Yahoo Finance is always available without a key; paid keys improve coverage.
  const stocksReady = true;
  const paidEquityConfigured =
    polygonConfigured || finnhubConfigured || alphaVantageConfigured;
  const bitcoinReady = true; // CoinGecko free tier without key
  const fundamentalsReady = roicConfigured || finnhubConfigured;

  const stocksChain = [
    "Yahoo Finance (free)",
    ...(polygonConfigured ? ["Polygon.io"] : []),
    ...(finnhubConfigured ? ["Finnhub"] : []),
    ...(alphaVantageConfigured ? ["Alpha Vantage"] : []),
  ];

  const fundamentalsChain: string[] = [];
  if (roicConfigured) fundamentalsChain.push("ROIC.ai");
  if (finnhubConfigured) fundamentalsChain.push("Finnhub metrics");
  if (!fundamentalsChain.length) fundamentalsChain.push("(none)");

  const { cache, lastRefreshAt, fundamentalsCacheStats, cacheSources } =
    await withServiceDb(async (db) => {
      let cache = emptyCache();
      let lastRefreshAt: string | null = null;
      let fundamentalsCacheStats = emptyCache();
      let cacheSources: OpsMarketDataSourceCount[] = [];

      try {
        const rows = await db.select().from(priceCache);
        let fresh = 0;
        let liveRows = 0;
        let testStubCount = 0;
        for (const row of rows) {
          if (isOpsPriceCacheTestStub(row.source)) {
            testStubCount += 1;
            continue;
          }
          liveRows += 1;
          if (isPriceCacheFresh(row.fetchedAt, row.assetClass)) fresh += 1;
        }
        // Latest live vendor mark (ignore e2e stubs for ops age).
        const liveSorted = rows
          .filter((row) => !isOpsPriceCacheTestStub(row.source))
          .map((row) => row.fetchedAt)
          .filter(Boolean)
          .sort((a, b) => {
            const ta = a instanceof Date ? a.getTime() : Date.parse(String(a));
            const tb = b instanceof Date ? b.getTime() : Date.parse(String(b));
            return tb - ta;
          });
        const latestFetched = liveSorted[0] ?? null;
        const last =
          latestFetched instanceof Date
            ? latestFetched.toISOString()
            : latestFetched
              ? new Date(latestFetched).toISOString()
              : null;
        cache = {
          totalSymbols: liveRows,
          freshCount: fresh,
          staleCount: Math.max(0, liveRows - fresh),
          testStubCount,
        };
        lastRefreshAt = last;
        cacheSources = aggregateOpsPriceCacheSources(rows);
      } catch {
        // price_cache unavailable
      }

      try {
        const fundRows = await db.select().from(fundamentalsCache);
        let fundFresh = 0;
        for (const row of fundRows) {
          const source = parseFundamentalsSource(row.source);
          if (
            isFundamentalsCacheFresh(
              row.fetchedAt,
              Date.now(),
              fundamentalsCacheTtlMs(source),
            )
          ) {
            fundFresh += 1;
          }
        }
        fundamentalsCacheStats = {
          totalSymbols: fundRows.length,
          freshCount: fundFresh,
          staleCount: Math.max(0, fundRows.length - fundFresh),
        };
      } catch {
        // fundamentals_cache missing until migration 0078
      }

      return { cache, lastRefreshAt, fundamentalsCacheStats, cacheSources };
    });

  const readiness = resolveOpsMarketDataReadiness({
    stocksReady,
    bitcoinReady,
  });

  const now = new Date();
  const newestMarkAgeMinutes = minutesSinceIso(lastRefreshAt, now.getTime());
  const priceCacheStaleForHealth =
    newestMarkAgeMinutes != null &&
    newestMarkAgeMinutes > priceCacheHealthStaleMinutes(now);
  const servedBy = dominantLiveCacheSource(cacheSources);
  const marketActiveNow = isPriceRefreshMarketActive(now);
  const marketWindow = defaultMarketDataWindow();

  let recentPriceCrons: OpsMarketDataIntegrationReport["recentPriceCrons"] = [];
  try {
    const rows = await getRecentCronRuns("cron.price_refresh", 12);
    recentPriceCrons = rows.map((row) =>
      parseOpsPriceCronRun({
        createdAt: row.createdAt,
        metadata: row.metadata,
      }),
    );
  } catch {
    recentPriceCrons = [];
  }
  const lastPriceCron = recentPriceCrons[0] ?? null;
  const xbt = await readOpsXbtReferenceStatus(now);

  const tips = buildMarketDataTips({
    readiness,
    paidEquityConfigured,
    newestMarkAgeMinutes,
    priceCacheStaleForHealth,
    testStubCount: cache.testStubCount ?? 0,
    lastPriceCron,
    marketActiveNow,
    servedBy,
  });

  return {
    generatedAt: now.toISOString(),
    deploymentMode: isSaaS() ? "saas" : "sovereign",
    captainKeysBlocked: !pricingUserKeysAllowed(),
    polygonConfigured,
    finnhubConfigured,
    coingeckoConfigured,
    alphaVantageConfigured,
    roicConfigured,
    stocksReady,
    paidEquityConfigured,
    bitcoinReady,
    fundamentalsReady,
    readiness,
    stocksChain,
    fundamentalsChain,
    lastRefreshAt,
    cache,
    cacheSources,
    fundamentalsCache: fundamentalsCacheStats,
    providers: buildOpsMarketDataProviderFlags({
      polygonConfigured,
      finnhubConfigured,
      coingeckoConfigured,
      alphaVantageConfigured,
    }),
    fundamentalProviders: buildOpsFundamentalsProviderFlags({
      roicConfigured,
      finnhubConfigured,
    }),
    consoleLinks: OPS_MARKET_DATA_CONSOLE_LINKS,
    newestMarkAgeMinutes,
    priceCacheStaleForHealth,
    marketActiveNow,
    marketWindow,
    servedBy,
    lastPriceCron,
    recentPriceCrons,
    tips,
    xbt,
  };
}
