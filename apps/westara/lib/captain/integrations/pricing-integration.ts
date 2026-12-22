import "server-only";

import { desc } from "drizzle-orm";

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

async function loadCacheStats(): Promise<PricingCacheStats> {
  return withServiceDb(async (db) => {
    const rows = await db.select().from(priceCache);
    let fresh = 0;
    for (const row of rows) {
      if (isPriceCacheFresh(row.fetchedAt, row.assetClass)) fresh += 1;
    }
    return {
      totalSymbols: rows.length,
      freshCount: fresh,
      staleCount: Math.max(0, rows.length - fresh),
    };
  });
}

async function loadLastRefreshAt(): Promise<string | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ fetchedAt: priceCache.fetchedAt })
      .from(priceCache)
      .orderBy(desc(priceCache.fetchedAt))
      .limit(1);
    if (!row?.fetchedAt) return null;
    const d =
      row.fetchedAt instanceof Date ? row.fetchedAt : new Date(row.fetchedAt);
    return d.toISOString();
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
  const [settings, creds, cache, lastRefreshAt] = await Promise.all([
    getPricingIntegrationSettings(userId),
    resolvePricingCredentials(userId),
    loadCacheStats(),
    loadLastRefreshAt(),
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
    lastRefreshAt,
    cache,
    sampleQuotes,
    userKeysAllowed: creds.userKeysAllowed,
    managedByPlatform: !creds.userKeysAllowed,
  };
}

export async function fetchSampleQuotes(
  creds: ResolvedPricingCredentials,
): Promise<PricingSampleQuote[]> {
  const out: PricingSampleQuote[] = [];
  const usdEur =
    (creds.polygonApiKey
      ? await fetchPolygonUsdEur(creds.polygonApiKey)
      : null) ?? creds.eurUsdFallback;

  // Sample quote only. A CoinGecko 429 must not blank Integrationen.
  let cg: Awaited<ReturnType<typeof fetchCoinGeckoPrices>>;
  try {
    cg = await fetchCoinGeckoPrices(["BTC"], creds.coingeckoApiKey);
  } catch {
    cg = new Map<string, { priceEur: number; changePct: number | null }>();
  }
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

  if (creds.polygonApiKey) {
    try {
      const mstr = await fetchPolygonQuote("MSTR", creds.polygonApiKey);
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
    } catch {
      // rate limit — skip sample
    }
  }

  return out;
}
