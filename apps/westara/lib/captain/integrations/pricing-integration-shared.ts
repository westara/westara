/** Client-safe market data integration types. */

export const POLYGON_CONSOLE_URL = "https://polygon.io/dashboard";
export const COINGECKO_CONSOLE_URL = "https://www.coingecko.com/en/api";
export const FINNHUB_CONSOLE_URL = "https://finnhub.io/dashboard";
/** Free key signup — last-resort equity + FX fallback. */
export const ALPHA_VANTAGE_CONSOLE_URL =
  "https://www.alphavantage.co/support/#api-key";
/** Thin Fleet fundamentals (P/E, ROIC, …) — optional preferred vendor. */
export const ROIC_CONSOLE_URL = "https://www.roic.ai/pricing";

export type PricingKeySource = "user" | "env" | "none" | "free";

export type PricingProviderStatus = {
  configured: boolean;
  keySource: PricingKeySource;
  apiKeyMasked: string | null;
  hasUserApiKey: boolean;
};

export type PricingSampleQuote = {
  symbol: string;
  label: string;
  priceEur: number;
  changePct24h: number | null;
  source: string;
  assetClass: "bitcoin" | "stock";
};

export type PricingCacheStats = {
  totalSymbols: number;
  freshCount: number;
  staleCount: number;
};

export type PricingIntegrationStatus = {
  polygon: PricingProviderStatus;
  coingecko: PricingProviderStatus;
  finnhub: PricingProviderStatus;
  /** True when stocks can refresh (Polygon, Finnhub, or Alpha Vantage env). */
  stocksReady: boolean;
  /** True when Bitcoin can refresh (CoinGecko free tier or keyed). */
  bitcoinReady: boolean;
  stocksChain: string[];
  lastRefreshAt: string | null;
  cache: PricingCacheStats;
  sampleQuotes: PricingSampleQuote[];
  /**
   * Sovereign: captains may paste personal quote keys.
   * SaaS: false — keys are platform-managed in Ops / Vercel env only.
   */
  userKeysAllowed: boolean;
  /** SaaS: prices come from Westara-managed providers. */
  managedByPlatform: boolean;
};

export type PricingIntegrationSettings = {
  polygonApiKey: string | null;
  finnhubApiKey: string | null;
  coingeckoApiKey: string | null;
};

export type PricingTestResult = {
  ok: boolean;
  testedAt: string;
  quotes: PricingSampleQuote[];
  errors: string[];
  latencyMs: number;
};

export function maskApiKey(
  key: string | null,
  opts?: { prefix?: string; visibleTail?: number },
): string | null {
  if (!key) return null;
  const tail = opts?.visibleTail ?? 4;
  if (key.length <= tail + 3) return "••••";
  const prefix = opts?.prefix ?? key.slice(0, Math.min(4, key.length));
  return `${prefix}…${key.slice(-tail)}`;
}

export function isLikelyPolygonKey(value: string): boolean {
  const v = value.trim();
  return v.length >= 16;
}

export function isLikelyFinnhubKey(value: string): boolean {
  const v = value.trim();
  return v.length >= 20;
}

export function isLikelyCoingeckoKey(value: string): boolean {
  const v = value.trim();
  return v.length >= 8;
}
