import "server-only";

const PRICING_FETCH_TIMEOUT_MS = 12_000;
const POLYGON_BASE = "https://api.polygon.io";

export const POLYGON_RATE_LIMIT_ERROR = "polygon_rate_limit";

export function isPolygonRateLimitError(err: unknown): boolean {
  return err instanceof Error && err.message === POLYGON_RATE_LIMIT_ERROR;
}

export type PolygonQuote = {
  priceUsd: number;
  changePct: number | null;
  source: "polygon_last" | "polygon_prev";
};

function num(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function fetchPolygonUsdEur(
  apiKey: string,
): Promise<number | null> {
  const url = new URL(`${POLYGON_BASE}/v2/aggs/ticker/C:USDEUR/prev`);
  url.searchParams.set("apiKey", apiKey);
  const res = await fetch(url, {
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { results?: Array<{ c?: number }> };
  const close = num(data.results?.[0]?.c);
  return close && close > 0 ? close : null;
}

async function polygonGet(path: string, apiKey: string): Promise<unknown> {
  const url = new URL(`${POLYGON_BASE}${path}`);
  url.searchParams.set("apiKey", apiKey);
  const res = await fetch(url, {
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
  });
  if (res.status === 429) {
    throw new Error(POLYGON_RATE_LIMIT_ERROR);
  }
  if (!res.ok) return null;
  return res.json();
}

export async function fetchPolygonQuote(
  symbol: string,
  apiKey: string,
): Promise<PolygonQuote | null> {
  try {
    const lastData = (await polygonGet(`/v2/last/trade/${symbol}`, apiKey)) as {
      results?: { p?: number };
      result?: { p?: number };
    } | null;

    const lastPx =
      num(lastData?.results?.p) ??
      num((lastData as { result?: { p?: number } })?.result?.p);
    if (lastPx && lastPx > 0) {
      return { priceUsd: lastPx, changePct: null, source: "polygon_last" };
    }

    const prevData = (await polygonGet(
      `/v2/aggs/ticker/${symbol}/prev`,
      apiKey,
    )) as {
      results?: Array<{ c?: number; o?: number }>;
    } | null;

    const bar = prevData?.results?.[0];
    const close = num(bar?.c);
    if (!close || close <= 0) return null;

    const open = num(bar?.o);
    const changePct = open && open > 0 ? ((close - open) / open) * 100 : null;

    return { priceUsd: close, changePct, source: "polygon_prev" };
  } catch (err) {
    if (isPolygonRateLimitError(err)) {
      throw err;
    }
    return null;
  }
}

function berlinDateFromMs(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
  }).format(new Date(ms));
}

/** Calendar days needed to cover `tradingDays` sessions (weekends + holidays). */
export function polygonCalendarLookbackDays(tradingDays: number): number {
  const days = Math.max(1, tradingDays);
  return Math.ceil(days * (365 / 252)) + 40;
}

/** Daily OHLC aggregates for momentum history backfill. */
export async function fetchPolygonDailyHistory(
  tickers: string[],
  apiKey: string,
  maxDays = 200,
): Promise<Array<{ date: string; close: number }>> {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - polygonCalendarLookbackDays(maxDays));
  const fromStr = from.toISOString().slice(0, 10);
  const toStr = to.toISOString().slice(0, 10);

  const seen = new Set<string>();
  let best: Array<{ date: string; close: number }> = [];

  for (const ticker of tickers) {
    const normalized = ticker.trim().toUpperCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);

    let data: { results?: Array<{ t?: number; c?: number }> } | null;
    try {
      data = (await polygonGet(
        `/v2/aggs/ticker/${encodeURIComponent(normalized)}/range/1/day/${fromStr}/${toStr}?adjusted=true`,
        apiKey,
      )) as { results?: Array<{ t?: number; c?: number }> } | null;
    } catch (err) {
      if (isPolygonRateLimitError(err)) break;
      throw err;
    }

    const bars = (data?.results ?? [])
      .map((bar) => {
        const close = num(bar.c);
        const ts = bar.t;
        if (close == null || close <= 0 || ts == null) return null;
        return { date: berlinDateFromMs(ts), close };
      })
      .filter((b): b is { date: string; close: number } => b != null)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-maxDays);

    if (bars.length > best.length) best = bars;
    if (bars.length >= 35) return bars;
  }

  return best;
}
