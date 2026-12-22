import "server-only";

/*
 * Keyless fiat FX from Yahoo's chart endpoint (the same provider that prices
 * Yahoo stock quotes). Used after the keyed providers and before the static
 * fallback table, so production without Polygon / Alpha Vantage keys still
 * converts with a real rate instead of the hard-coded fallback.
 */

const YAHOO_CHART_BASE = "https://query1.finance.yahoo.com/v8/finance/chart";
const YAHOO_FX_TIMEOUT_MS = 8_000;
const FIAT_CODE = /^[A-Z]{3}$/;

/** Yahoo FX symbol: `USDEUR=X` = 1 USD priced in EUR. Fiat ISO codes only. */
export function yahooFxSymbol(from: string, to: string): string | null {
  const f = from.trim().toUpperCase();
  const t = to.trim().toUpperCase();
  if (f === t || !FIAT_CODE.test(f) || !FIAT_CODE.test(t)) return null;
  if (f === "BTC" || t === "BTC") return null;
  return `${f}${t}=X`;
}

type YahooFxChart = {
  chart?: {
    result?: Array<{
      meta?: { regularMarketPrice?: unknown; currency?: unknown };
    }>;
  };
};

/** Units of `to` per 1 `from`, or null (unknown pair, bad payload, outage). */
export async function fetchYahooFxPair(
  from: string,
  to: string,
): Promise<number | null> {
  const symbol = yahooFxSymbol(from, to);
  if (!symbol) return null;
  const url = new URL(`${YAHOO_CHART_BASE}/${encodeURIComponent(symbol)}`);
  url.searchParams.set("interval", "1d");
  url.searchParams.set("range", "1d");
  try {
    const res = await fetch(url, {
      next: { revalidate: 0 },
      signal: AbortSignal.timeout(YAHOO_FX_TIMEOUT_MS),
      headers: { "User-Agent": "westara/1.0" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as YahooFxChart;
    const meta = data.chart?.result?.[0]?.meta;
    // The quote must be priced in the target currency (else it is not this pair).
    const currency = String(meta?.currency ?? "")
      .trim()
      .toUpperCase();
    if (currency !== to.trim().toUpperCase()) return null;
    const rate = Number(meta?.regularMarketPrice);
    return Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}
