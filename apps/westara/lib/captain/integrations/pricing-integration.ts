import "server-only";

import {
  maskApiKey,
  type PricingCacheStats,
  type PricingIntegrationStatus,
  type PricingProviderStatus,
  type PricingSampleQuote,
} from "@/lib/captain/integrations/pricing-integration-shared";
import { fetchCoinGeckoPrices } from "@/lib/captain/pricing/coingecko-client";
import {
  fetchPolygonQuote,
  fetchPolygonUsdEur,
} from "@/lib/captain/pricing/polygon-client";
import { isPriceCacheFresh } from "@/lib/captain/pricing/price-ttl-shared";
import {
  type ResolvedPricingCredentials,
  resolvePricingCredentials,
} from "@/lib/captain/pricing/pricing-credentials";
import { getPricingIntegrationSettings } from "@/lib/captain/profile/user-settings";
import { withServiceDb } from "@/lib/db";
import { priceCache } from "@/lib/db/domain-schema";

function providerStatus(
  configured: boolean,
  keySource: PricingProviderStatus["keySource"],
  apiKey: string | null,
  hasUserKey: boolean,
): PricingProviderStatus {
  return {
    configured,
    keySource,
    apiKeyMasked: keySource === "user" && apiKey ? maskApiKey(apiKey) : null,
    hasUserApiKey: hasUserKey,
  };
}

const SAMPLE_QUOTES_TTL_MS = 5 * 60_000;
const sampleQuotesCache = new Map<
  string,
  { quotes: PricingSampleQuote[]; expiresAt: number }
>();

async function loadCacheSummary(): Promise<{
  cache: PricingCacheStats;
  lastRefreshAt: string | null;
}> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        fetchedAt: priceCache.fetchedAt,
        assetClass: priceCache.assetClass,
      })
      .from(priceCache);
    let fresh = 0;
    let latestMs = -1;
    for (const row of rows) {
      if (isPriceCacheFresh(row.fetchedAt, row.assetClass)) fresh += 1;
      if (row.fetchedAt) {
        const ms =
          row.fetchedAt instanceof Date
            ? row.fetchedAt.getTime()
            : new Date(row.fetchedAt).getTime();
        if (Number.isFinite(ms) && ms > latestMs) latestMs = ms;
      }
    }
    return {
      cache: {
        totalSymbols: rows.length,
        freshCount: fresh,
        staleCount: Math.max(0, rows.length - fresh),
      },
      lastRefreshAt: latestMs >= 0 ? new Date(latestMs).toISOString() : null,
    };
  });
}

function stocksChain(creds: ResolvedPricingCredentials): string[] {
  const chain: string[] = ["Yahoo Finance (EU)"];
  if (creds.polygonApiKey) chain.push("Polygon.io");
  if (creds.finnhubApiKey) chain.push("Finnhub");
  if (creds.alphaVantageApiKey) chain.push("Alpha Vantage");
  return chain;
}

export async function getPricingIntegrationStatus(
  userId: string,
): Promise<PricingIntegrationStatus> {
  const [settings, creds, cacheSummary] = await Promise.all([
    getPricingIntegrationSettings(userId),
    resolvePricingCredentials(userId),
    loadCacheSummary(),
  ]);

  const polygon = providerStatus(
    Boolean(creds.polygonApiKey),
    creds.sources.polygon,
    settings.polygonApiKey,
    Boolean(settings.polygonApiKey),
  );
  const coingecko = providerStatus(
    true,
    creds.sources.coingecko,
    settings.coingeckoApiKey,
    Boolean(settings.coingeckoApiKey),
  );
  const finnhub = providerStatus(
    Boolean(creds.finnhubApiKey),
    creds.sources.finnhub,
    settings.finnhubApiKey,
    Boolean(settings.finnhubApiKey),
  );

  const sampleQuotes = await fetchSampleQuotes(creds);

  return {
    polygon,
    coingecko,
    finnhub,
    // Yahoo Finance is always available without a key; paid keys improve US coverage.
    stocksReady: true,
    bitcoinReady: true,
    stocksChain: stocksChain(creds),
    lastRefreshAt: cacheSummary.lastRefreshAt,
    cache: cacheSummary.cache,
    sampleQuotes,
    userKeysAllowed: creds.userKeysAllowed,
    managedByPlatform: !creds.userKeysAllowed,
  };
}

export async function fetchSampleQuotes(
  creds: ResolvedPricingCredentials,
): Promise<PricingSampleQuote[]> {
  const cacheActive =
    process.env.NODE_ENV !== "test" && process.env.VITEST !== "true";
  const cacheKey = `${Boolean(creds.polygonApiKey)}:${Boolean(creds.coingeckoApiKey)}`;
  if (cacheActive) {
    const cached = sampleQuotesCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.quotes;
    }
  }

  // Run all external sample fetches in parallel instead of 3 sequential calls.
  const [usdEurRaw, cg, mstr] = await Promise.all([
    creds.polygonApiKey
      ? fetchPolygonUsdEur(creds.polygonApiKey).catch(() => null)
      : Promise.resolve(null),
    fetchCoinGeckoPrices(["BTC"], creds.coingeckoApiKey).catch(
      () => new Map<string, { priceEur: number; changePct: number | null }>(),
    ),
    creds.polygonApiKey
      ? fetchPolygonQuote("MSTR", creds.polygonApiKey).catch(() => null)
      : Promise.resolve(null),
  ]);

  const usdEur = usdEurRaw ?? creds.eurUsdFallback;
  const out: PricingSampleQuote[] = [];
  const btc = cg.get("BTC");
  if (btc) {
    out.push({
      symbol: "BTC",
      label: "Bitcoin",
      priceEur: btc.priceEur,
      changePct24h: btc.changePct,
      source: "coingecko",
      assetClass: "bitcoin",
    });
  }

  if (mstr) {
    out.push({
      symbol: "MSTR",
      label: "MicroStrategy",
      priceEur: mstr.priceUsd * usdEur,
      changePct24h: mstr.changePct,
      source: mstr.source,
      assetClass: "stock",
    });
  }

  if (cacheActive && out.length > 0) {
    sampleQuotesCache.set(cacheKey, {
      quotes: out,
      expiresAt: Date.now() + SAMPLE_QUOTES_TTL_MS,
    });
  }

  return out;
}
