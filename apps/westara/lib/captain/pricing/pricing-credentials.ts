import "server-only";

import type { PricingIntegrationSettings } from "@/lib/captain/integrations/pricing-integration-shared";
import { getPricingIntegrationSettings } from "@/lib/captain/profile/user-settings";
import { isSaaS } from "@/lib/deployment/mode";

export type ResolvedPricingCredentials = {
  polygonApiKey: string | null;
  finnhubApiKey: string | null;
  coingeckoApiKey: string | null;
  alphaVantageApiKey: string | null;
  eurUsdFallback: number;
  sources: {
    polygon: "user" | "env" | "none";
    finnhub: "user" | "env" | "none";
    coingecko: "user" | "env" | "free";
    alphaVantage: "env" | "none";
  };
  /**
   * SaaS: platform env only (captain BYOK ignored).
   * Sovereign: captain keys may override env.
   */
  userKeysAllowed: boolean;
};

function envKey(name: string): string | null {
  const v = process.env[name]?.trim();
  return v || null;
}

function numEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** True when captains may store personal quote keys (sovereign only). */
export function pricingUserKeysAllowed(): boolean {
  return !isSaaS();
}

export async function resolvePricingCredentials(
  userId?: string | null,
): Promise<ResolvedPricingCredentials> {
  const allowUserKeys = pricingUserKeysAllowed();

  let user: PricingIntegrationSettings = {
    polygonApiKey: null,
    finnhubApiKey: null,
    coingeckoApiKey: null,
  };

  // SaaS: never load/use per-tenant quote keys — platform env only.
  if (userId && allowUserKeys) {
    user = await getPricingIntegrationSettings(userId);
  }

  const polygonEnv = envKey("POLYGON_API_KEY");
  const finnhubEnv = envKey("FINNHUB_API_KEY");
  const coingeckoEnv = envKey("COINGECKO_API_KEY");
  const avEnv = envKey("ALPHA_VANTAGE_API_KEY");

  const polygonUser = allowUserKeys ? user.polygonApiKey : null;
  const finnhubUser = allowUserKeys ? user.finnhubApiKey : null;
  const coingeckoUser = allowUserKeys ? user.coingeckoApiKey : null;

  return {
    polygonApiKey: polygonUser ?? polygonEnv,
    finnhubApiKey: finnhubUser ?? finnhubEnv,
    coingeckoApiKey: coingeckoUser ?? coingeckoEnv,
    alphaVantageApiKey: avEnv,
    eurUsdFallback: numEnv("EUR_USD_FALLBACK_RATE", 0.92),
    sources: {
      polygon: polygonUser ? "user" : polygonEnv ? "env" : "none",
      finnhub: finnhubUser ? "user" : finnhubEnv ? "env" : "none",
      coingecko: coingeckoUser ? "user" : coingeckoEnv ? "env" : "free",
      alphaVantage: avEnv ? "env" : "none",
    },
    userKeysAllowed: allowUserKeys,
  };
}
