import "server-only";

const POLYGON_BASE = "https://api.polygon.io";

function num(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Polygon forex ticker: C:USDEUR = USD priced in EUR. */
export function polygonFxTicker(from: string, to: string): string | null {
  const f = from.trim().toUpperCase();
  const t = to.trim().toUpperCase();
  if (f === t) return null;
  return `C:${f}${t}`;
}

export async function fetchPolygonFxPair(
  from: string,
  to: string,
  apiKey: string,
): Promise<number | null> {
  const ticker = polygonFxTicker(from, to);
  if (!ticker) return 1;

  const url = new URL(`${POLYGON_BASE}/v2/aggs/ticker/${ticker}/prev`);
  url.searchParams.set("apiKey", apiKey);
  const res = await fetch(url, { next: { revalidate: 0 } });
  if (!res.ok) return null;

  const data = (await res.json()) as { results?: Array<{ c?: number }> };
  const close = num(data.results?.[0]?.c);
  return close && close > 0 ? close : null;
}
