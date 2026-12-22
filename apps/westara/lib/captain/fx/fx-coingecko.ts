import "server-only";

import { fetchCoinGeckoPrices } from "@/lib/captain/pricing/coingecko-client";

/** EUR quoted per 1 BTC (CoinGecko simple/price). */
export async function fetchBtcPriceInEur(
  apiKey?: string | null,
): Promise<number | null> {
  const prices = await fetchCoinGeckoPrices(["BTC"], apiKey);
  const priceEur = prices.get("BTC")?.priceEur;
  return priceEur != null && priceEur > 0 ? priceEur : null;
}
