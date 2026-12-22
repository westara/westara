/** Client-safe fetch helper for fleet position detail sheets. */

import type { PositionSheetData } from "@/lib/captain/fleet/fleet-position-shared";
import type { EquityFundamentalsSnapshot } from "@/lib/captain/fundamentals/fundamentals-shared";
import { assetClassSupportsFundamentals } from "@/lib/captain/fundamentals/fundamentals-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type { PositionSheetData };

export async function fetchFleetPositionClient(params: {
  symbol: string;
  assetClass: string;
  accountId: string;
  pricingTicker?: string | null;
}): Promise<PositionSheetData> {
  const search = new URLSearchParams({
    symbol: params.symbol,
    assetClass: params.assetClass,
    accountId: params.accountId,
  });
  if (params.pricingTicker?.trim()) {
    search.set("pricingTicker", params.pricingTicker.trim());
  }
  const res = await fetch(
    withHouseholdPersonQuery(`/api/fleet/position?${search}`),
    { cache: "no-store" },
  );
  const data = (await res.json().catch(() => null)) as
    | (PositionSheetData & { error?: string })
    | null;
  if (!res.ok || !data) {
    throw new Error(data?.error ?? "Could not load position.");
  }
  if ("error" in data && data.error) {
    throw new Error(data.error);
  }
  return data;
}

/**
 * Live fundamentals refresh — deferred after position sheet open so chart/trades
 * never wait on ROIC/Finnhub.
 */
export async function fetchFleetFundamentalsClient(params: {
  symbol: string;
  assetClass: string;
  pricingTicker?: string | null;
}): Promise<EquityFundamentalsSnapshot | null> {
  if (!assetClassSupportsFundamentals(params.assetClass)) {
    return null;
  }
  const search = new URLSearchParams({
    symbol: params.symbol,
    assetClass: params.assetClass,
  });
  if (params.pricingTicker?.trim()) {
    search.set("pricingTicker", params.pricingTicker.trim());
  }
  const res = await fetch(`/api/fleet/fundamentals?${search}`, {
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as {
    fundamentals?: EquityFundamentalsSnapshot | null;
  } | null;
  return data?.fundamentals ?? null;
}
