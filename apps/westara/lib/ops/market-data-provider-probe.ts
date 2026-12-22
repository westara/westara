import "server-only";

import { fetchCoinGeckoPrices } from "@/lib/captain/pricing/coingecko-client";
import { fetchFinnhubQuote } from "@/lib/captain/pricing/finnhub-client";
import {
  fetchPolygonQuote,
  fetchPolygonUsdEur,
} from "@/lib/captain/pricing/polygon-client";
import {
  type ResolvedPricingCredentials,
  resolvePricingCredentials,
} from "@/lib/captain/pricing/pricing-credentials";
import { fetchYfinanceQuote } from "@/lib/captain/pricing/yfinance-client";
import { logger } from "@/lib/logger";
import {
  buildOpsMarketDataProbeReport,
  type OpsMarketDataProbeReport,
  type OpsMarketDataProbeResult,
  type OpsMarketDataProbeStatus,
} from "@/lib/ops/market-data-provider-probe-shared";

const PROBE_US = "AAPL";
const PROBE_EU = "SAP.DE";
const PROBE_BTC = "BTC";

function num(value: string | undefined): number | null {
  if (!value) return null;
  const cleaned = value.replace("%", "").trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

async function fetchAlphaVantageProbeQuote(
  symbol: string,
  apiKey: string,
  usdEur: number,
): Promise<{ priceEur: number; changePct: number | null } | null> {
  const url = new URL("https://www.alphavantage.co/query");
  url.searchParams.set("function", "GLOBAL_QUOTE");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("apikey", apiKey);

  const res = await fetch(url, { next: { revalidate: 0 } });
  if (!res.ok) return null;

  const data = (await res.json()) as {
    "Global Quote"?: Record<string, string>;
    Note?: string;
    Information?: string;
  };

  if (data.Note || data.Information) {
    throw new Error("alpha_vantage_rate_limit");
  }

  const quote = data["Global Quote"];
  const priceUsd = num(quote?.["05. price"]);
  if (priceUsd == null || priceUsd <= 0) return null;

  return {
    priceEur: priceUsd * usdEur,
    changePct: num(quote?.["10. change percent"]),
  };
}

async function timedProbe(
  run: () => Promise<{
    status: OpsMarketDataProbeStatus;
    symbol: string | null;
    priceEur: number | null;
    changePct: number | null;
    source: string | null;
    detail: string | null;
  }>,
  fallbackSymbol: string | null = null,
): Promise<{
  status: OpsMarketDataProbeStatus;
  symbol: string | null;
  priceEur: number | null;
  changePct: number | null;
  source: string | null;
  detail: string | null;
  latencyMs: number;
}> {
  const started = Date.now();
  try {
    const result = await run();
    return { ...result, latencyMs: Date.now() - started };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Probe failed";
    if (message.includes("rate_limit")) {
      return {
        status: "rate_limited",
        symbol: fallbackSymbol,
        priceEur: null,
        changePct: null,
        source: null,
        detail: "Vendor rate limited this probe",
        latencyMs: Date.now() - started,
      };
    }
    return {
      status: "failed",
      symbol: fallbackSymbol,
      priceEur: null,
      changePct: null,
      source: null,
      detail: message.slice(0, 160),
      latencyMs: Date.now() - started,
    };
  }
}

function roundPrice(price: number | null): number | null {
  if (price == null || !Number.isFinite(price)) return null;
  return Math.round(price * 100) / 100;
}

async function resolveUsdEur(creds: ResolvedPricingCredentials): Promise<{
  usdEur: number;
  source: "polygon" | "fallback";
}> {
  if (creds.polygonApiKey) {
    try {
      const rate = await fetchPolygonUsdEur(creds.polygonApiKey);
      if (rate && rate > 0) return { usdEur: rate, source: "polygon" };
    } catch {
      // fall through
    }
  }
  return { usdEur: creds.eurUsdFallback, source: "fallback" };
}

/**
 * Live platform quote-provider probe for Ops.
 * Hits each vendor independently with fixed public symbols.
 * Never returns API keys or raw vendor secrets.
 */
export async function runOpsMarketDataProviderProbe(): Promise<OpsMarketDataProbeReport> {
  const creds = await resolvePricingCredentials(null);
  const { usdEur, source: fxSource } = await resolveUsdEur(creds);
  const results: OpsMarketDataProbeResult[] = [];

  // Yahoo EU (no key) — primary EU path in stock-quote-router.
  {
    const timed = await timedProbe(async () => {
      const q = await fetchYfinanceQuote(PROBE_EU, usdEur);
      if (!q) {
        return {
          status: "failed",
          symbol: PROBE_EU,
          priceEur: null,
          changePct: null,
          source: null,
          detail: "No Yahoo chart quote for EU sample",
        };
      }
      return {
        status: "ok",
        symbol: PROBE_EU,
        priceEur: q.priceEur,
        changePct: q.changePct,
        source: q.source,
        detail: `FX via ${fxSource}`,
      };
    }, PROBE_EU);
    results.push({
      provider: "yahoo_eu",
      label: "Yahoo Finance (EU)",
      configured: true,
      ...timed,
      priceEur: roundPrice(timed.priceEur),
    });
  }

  // Yahoo US (no key) — US fallback after Polygon/Finnhub.
  {
    const timed = await timedProbe(async () => {
      const q = await fetchYfinanceQuote(PROBE_US, usdEur);
      if (!q) {
        return {
          status: "failed",
          symbol: PROBE_US,
          priceEur: null,
          changePct: null,
          source: null,
          detail: "No Yahoo chart quote for US sample",
        };
      }
      return {
        status: "ok",
        symbol: PROBE_US,
        priceEur: q.priceEur,
        changePct: q.changePct,
        source: q.source,
        detail: `FX via ${fxSource}`,
      };
    }, PROBE_US);
    results.push({
      provider: "yahoo_us",
      label: "Yahoo Finance (US)",
      configured: true,
      ...timed,
      priceEur: roundPrice(timed.priceEur),
    });
  }
  if (!creds.polygonApiKey) {
    results.push({
      provider: "polygon",
      label: "Polygon.io",
      configured: false,
      status: "skipped",
      symbol: PROBE_US,
      priceEur: null,
      changePct: null,
      source: null,
      latencyMs: 0,
      detail: "POLYGON_API_KEY not set",
    });
  } else {
    const polygonKey = creds.polygonApiKey;
    const timed = await timedProbe(async () => {
      const q = await fetchPolygonQuote(PROBE_US, polygonKey);
      if (!q) {
        return {
          status: "failed",
          symbol: PROBE_US,
          priceEur: null,
          changePct: null,
          source: null,
          detail: "Polygon returned no quote for US sample",
        };
      }
      return {
        status: "ok",
        symbol: PROBE_US,
        priceEur: q.priceUsd * usdEur,
        changePct: q.changePct,
        source: q.source,
        detail: `FX via ${fxSource}`,
      };
    }, PROBE_US);
    results.push({
      provider: "polygon",
      label: "Polygon.io",
      configured: true,
      ...timed,
      priceEur: roundPrice(timed.priceEur),
    });
  }
  if (!creds.finnhubApiKey) {
    results.push({
      provider: "finnhub",
      label: "Finnhub",
      configured: false,
      status: "skipped",
      symbol: PROBE_US,
      priceEur: null,
      changePct: null,
      source: null,
      latencyMs: 0,
      detail: "FINNHUB_API_KEY not set",
    });
  } else {
    const finnhubKey = creds.finnhubApiKey;
    const timed = await timedProbe(async () => {
      const q = await fetchFinnhubQuote(PROBE_US, finnhubKey, {
        market: "US",
        usdEur,
      });
      if (!q) {
        return {
          status: "failed",
          symbol: PROBE_US,
          priceEur: null,
          changePct: null,
          source: null,
          detail: "Finnhub returned no quote for US sample",
        };
      }
      return {
        status: "ok",
        symbol: PROBE_US,
        priceEur: q.priceEur,
        changePct: q.changePct,
        source: "finnhub",
        detail: `FX via ${fxSource}`,
      };
    }, PROBE_US);
    results.push({
      provider: "finnhub",
      label: "Finnhub",
      configured: true,
      ...timed,
      priceEur: roundPrice(timed.priceEur),
    });
  }
  if (!creds.alphaVantageApiKey) {
    results.push({
      provider: "alpha_vantage",
      label: "Alpha Vantage",
      configured: false,
      status: "skipped",
      symbol: PROBE_US,
      priceEur: null,
      changePct: null,
      source: null,
      latencyMs: 0,
      detail: "ALPHA_VANTAGE_API_KEY not set",
    });
  } else {
    const avKey = creds.alphaVantageApiKey;
    const timed = await timedProbe(async () => {
      const q = await fetchAlphaVantageProbeQuote(PROBE_US, avKey, usdEur);
      if (!q) {
        return {
          status: "failed",
          symbol: PROBE_US,
          priceEur: null,
          changePct: null,
          source: null,
          detail: "Alpha Vantage returned no quote for US sample",
        };
      }
      return {
        status: "ok",
        symbol: PROBE_US,
        priceEur: q.priceEur,
        changePct: q.changePct,
        source: "alpha_vantage",
        detail: `FX via ${fxSource}`,
      };
    }, PROBE_US);
    results.push({
      provider: "alpha_vantage",
      label: "Alpha Vantage",
      configured: true,
      ...timed,
      priceEur: roundPrice(timed.priceEur),
    });
  }

  // CoinGecko BTC (free tier without key)
  {
    const timed = await timedProbe(async () => {
      const quotes = await fetchCoinGeckoPrices(
        [PROBE_BTC],
        creds.coingeckoApiKey,
      );
      const btc = quotes.get(PROBE_BTC);
      if (!btc) {
        return {
          status: "failed",
          symbol: PROBE_BTC,
          priceEur: null,
          changePct: null,
          source: null,
          detail: "CoinGecko returned no BTC quote",
        };
      }
      return {
        status: "ok",
        symbol: PROBE_BTC,
        priceEur: btc.priceEur,
        changePct: btc.changePct,
        source: "coingecko",
        detail: creds.coingeckoApiKey
          ? "Using COINGECKO_API_KEY"
          : "Free tier (no key)",
      };
    }, PROBE_BTC);
    results.push({
      provider: "coingecko",
      label: "CoinGecko (BTC)",
      // Free tier always available; key only improves limits.
      configured: true,
      ...timed,
      priceEur: roundPrice(timed.priceEur),
    });
  }

  const report = buildOpsMarketDataProbeReport(results);
  logger.info("ops.market_data_provider_probe", {
    ok: report.summary.ok,
    failed: report.summary.failed,
    skipped: report.summary.skipped,
    rateLimited: report.summary.rateLimited,
    stocksPathHealthy: report.summary.stocksPathHealthy,
    bitcoinPathHealthy: report.summary.bitcoinPathHealthy,
  });
  return report;
}
