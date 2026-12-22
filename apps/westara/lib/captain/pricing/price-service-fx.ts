import "server-only";

import { eq } from "drizzle-orm";
import { getFxRateQuote } from "@/lib/captain/fx/fx-service";
import {
  DEFAULT_PORTFOLIO_BASE,
  isNonBookableFxSource,
  SUPPORTED_CURRENCIES,
} from "@/lib/captain/fx/fx-shared";
import type { ResolvedPricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { fetchUsdEurRateQuote } from "@/lib/captain/pricing/stock-quote-router";
import type { CaptainDb } from "@/lib/db";
import { profiles } from "@/lib/db/auth-schema";

export async function loadPortfolioBaseCurrency(
  db: CaptainDb,
  userId: string,
): Promise<string> {
  const [row] = await db
    .select({ baseCurrency: profiles.baseCurrency })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);
  const base = row?.baseCurrency?.trim().toUpperCase();
  return base || DEFAULT_PORTFOLIO_BASE;
}

/**
 * USD/EUR for a quote refresh. A static fallback is replaced by a real stored
 * or live rate from fx-service when one exists; otherwise `fallback` stays
 * true and USD-converted quotes are not written.
 */
export async function resolveUsdEurForRefresh(
  creds: ResolvedPricingCredentials,
): Promise<{ rate: number; fallback: boolean }> {
  const live = await fetchUsdEurRateQuote(creds);
  if (!live.fallback) return live;
  try {
    const fx = await getFxRateQuote("USD", "EUR");
    if (
      !isNonBookableFxSource(fx.source) &&
      Number.isFinite(fx.rate) &&
      fx.rate > 0
    ) {
      return { rate: fx.rate, fallback: false };
    }
  } catch {
    // keep the fallback flag
  }
  return live;
}

export function fxPairsTowardBase(
  base: string,
): Array<{ from: string; to?: string }> {
  return SUPPORTED_CURRENCIES.filter((code) => code !== base).map((from) => ({
    from,
    to: base,
  }));
}
