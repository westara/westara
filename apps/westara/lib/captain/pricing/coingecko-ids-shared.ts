import {
  displayCfdBookSymbol,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";

/** CoinGecko `ids` for book tickers. BTC.CFD prices as bitcoin, cache stays on the book ticker. */
export const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  XBT: "bitcoin",
  BITCOIN: "bitcoin",
  "BTC.CFD": "bitcoin",
  "XBT.CFD": "bitcoin",
  "BITCOIN.CFD": "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  ADA: "cardano",
  DOT: "polkadot",
  MATIC: "matic-network",
  LINK: "chainlink",
  AVAX: "avalanche-2",
  DOGE: "dogecoin",
  BCH: "bitcoin-cash",
  LTC: "litecoin",
  XRP: "ripple",
  // eToro Money coins. Each id was checked on 1 Oct 2026: CoinGecko
  // /coins/markets returns the matching symbol, and the EUR price agrees with
  // Kraken's EUR pair. MKR is left out on purpose (CoinGecko "maker" is
  // unranked after the Sky migration and Kraken has no MKR pair), so MKR shows
  // "price unavailable" instead of a guessed mark.
  UNI: "uniswap",
  ATOM: "cosmos",
  XLM: "stellar",
  NEAR: "near",
  TON: "the-open-network",
  TRX: "tron",
  SHIB: "shiba-inu",
  POL: "polygon-ecosystem-token",
  SUI: "sui",
  APT: "aptos",
  FIL: "filecoin",
  AAVE: "aave",
  BNB: "binancecoin",
  ETC: "ethereum-classic",
  XMR: "monero",
  ZEC: "zcash",
};

/**
 * Verified CoinGecko id for a coin symbol. Only call this for a holding that is
 * already known to be crypto (see `crypto-pricing-route-shared`): many of these
 * tickers are also real US stocks (ATOM Atomera, LTC LTC Properties, BCH Banco
 * de Chile, LINK Interlink), so a bare-symbol hit must never route a stock to
 * CoinGecko.
 */
export function lookupCoingeckoId(symbol: string): string | undefined {
  const upper = symbol.trim().toUpperCase();
  const core = displayCfdBookSymbol(upper);
  if (COINGECKO_IDS[upper]) return COINGECKO_IDS[upper];
  if (COINGECKO_IDS[core]) return COINGECKO_IDS[core];
  if (isBtcSymbol(upper)) return "bitcoin";
  return undefined;
}

/**
 * CoinGecko API id for a quote request: an explicit per-symbol id first, then
 * the verified map. Returns null for an unknown coin. Never guesses the id from
 * the lower-cased ticker ("atom" is not Cosmos), so an unknown coin gets no
 * quote and the holding shows "price unavailable".
 */
export function resolveCoingeckoApiId(
  symbol: string,
  coingeckoBySymbol?: ReadonlyMap<string, string>,
): string | null {
  const trimmed = symbol.trim();
  const hinted =
    coingeckoBySymbol?.get(trimmed)?.trim() ||
    coingeckoBySymbol?.get(trimmed.toUpperCase())?.trim();
  if (hinted) return hinted;
  return lookupCoingeckoId(trimmed) ?? null;
}
