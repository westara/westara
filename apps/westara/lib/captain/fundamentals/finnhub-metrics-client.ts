import "server-only";

import {
  buildFundamentalsSnapshot,
  type EquityFundamentalsSnapshot,
  hasAnyFundamentals,
} from "@/lib/captain/fundamentals/fundamentals-shared";
import { toFinnhubSymbol } from "@/lib/captain/pricing/finnhub-client";
import {
  detectMarket,
  toYfinanceSymbol,
} from "@/lib/captain/pricing/pricing-ticker-shared";

function num(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function firstNum(...values: unknown[]): number | null {
  for (const v of values) {
    const n = num(v);
    if (n != null) return n;
  }
  return null;
}

/**
 * Finnhub basic financials — works with existing FINNHUB_API_KEY.
 * Metrics are percent points or unitless ratios as documented by Finnhub.
 */
export async function fetchFinnhubFundamentals(
  symbol: string,
  apiKey: string,
  pricingTicker?: string | null,
): Promise<EquityFundamentalsSnapshot | null> {
  const market = detectMarket(pricingTicker?.trim() || symbol);
  const candidates = [
    pricingTicker?.trim(),
    symbol,
    market === "EU" ? toYfinanceSymbol(pricingTicker?.trim() || symbol) : null,
  ].filter(Boolean) as string[];

  const seen = new Set<string>();
  for (const candidate of candidates) {
    const sym = toFinnhubSymbol(candidate, market);
    if (!sym || seen.has(sym)) continue;
    seen.add(sym);

    const url = new URL("https://finnhub.io/api/v1/stock/metric");
    url.searchParams.set("symbol", sym);
    url.searchParams.set("metric", "all");
    url.searchParams.set("token", apiKey);

    const res = await fetch(url, { next: { revalidate: 0 } });
    if (res.status === 429) {
      throw new Error("finnhub_rate_limit");
    }
    if (!res.ok) continue;

    const data = (await res.json()) as {
      metric?: Record<string, unknown>;
      series?: unknown;
    };
    const m = data.metric;
    if (!m || typeof m !== "object") continue;

    const snapshot = buildFundamentalsSnapshot({
      symbol,
      peTtm: firstNum(
        m.peBasicExclExtraTTM,
        m.peTTM,
        m.peNormalizedAnnual,
        m.peExclExtraTTM,
      ),
      // Prefer true ROIC; ROI only as proxy — never ROE (different metric).
      roic: firstNum(m.roicTTM, m.roiAnnual, m.roiTTM),
      revenueGrowthYoy: firstNum(
        m.revenueGrowthTTMYoy,
        m.revenueGrowthQuarterlyYoy,
        m.revenueGrowth3Y,
      ),
      netDebtToEbitda: firstNum(m.netDebtToEBITDA, m.totalDebtToEBITDA),
      dividendYield: firstNum(
        m.currentDividendYieldTTM,
        m.dividendYieldIndicatedAnnual,
        m.dividendYieldTTM,
      ),
      asOf: null,
      source: "finnhub",
    });

    if (hasAnyFundamentals(snapshot)) return snapshot;
  }

  return null;
}
