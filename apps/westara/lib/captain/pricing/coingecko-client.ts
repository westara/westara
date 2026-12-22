import "server-only";

import { resolveCoingeckoApiId } from "@/lib/captain/pricing/coingecko-ids-shared";

const PRICING_FETCH_TIMEOUT_MS = 12_000;

function num(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function fetchCoinGeckoPrices(
  symbols: string[],
  apiKey?: string | null,
  coingeckoBySymbol?: Map<string, string>,
): Promise<Map<string, { priceEur: number; changePct: number | null }>> {
  const out = new Map<string, { priceEur: number; changePct: number | null }>();
  if (!symbols.length) return out;

  const idToSymbols = new Map<string, string[]>();
  for (const symbol of symbols) {
    const id = resolveCoingeckoApiId(symbol, coingeckoBySymbol);
    // Unknown coin: no request, no quote (never a guessed id).
    if (!id) continue;
    const list = idToSymbols.get(id) ?? [];
    list.push(symbol);
    idToSymbols.set(id, list);
  }

  if (!idToSymbols.size) return out;
  const ids = [...idToSymbols.keys()].join(",");
  const url = new URL("https://api.coingecko.com/api/v3/simple/price");
  url.searchParams.set("ids", ids);
  url.searchParams.set("vs_currencies", "eur");
  url.searchParams.set("include_24hr_change", "true");

  const headers: HeadersInit = {};
  if (apiKey) {
    headers["x-cg-demo-api-key"] = apiKey;
  }

  const res = await fetch(url, {
    headers,
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
  });
  if (res.status === 429) {
    throw new Error("coingecko_rate_limit");
  }
  if (!res.ok) return out;

  const data = (await res.json()) as Record<
    string,
    { eur?: number; eur_24h_change?: number }
  >;

  for (const [id, syms] of idToSymbols) {
    const row = data[id];
    const priceEur = num(row?.eur);
    if (priceEur == null || priceEur <= 0) continue;
    const changePct = num(row?.eur_24h_change);
    for (const symbol of syms) {
      out.set(symbol, { priceEur, changePct });
    }
  }

  return out;
}
