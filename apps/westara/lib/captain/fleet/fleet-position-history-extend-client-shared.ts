/** Client helper: background 2y tape extend — never blocks first paint. */

export type PositionHistoryExtendResult = {
  inserted: number;
  source: string;
  purgedBookRows: number;
};

export async function postPositionHistoryExtend(params: {
  symbol: string;
  assetClass?: string;
  pricingTicker?: string | null;
}): Promise<PositionHistoryExtendResult> {
  const res = await fetch("/api/fleet/position/history/extend", {
    method: "POST",
    headers: { "content-type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      symbol: params.symbol,
      assetClass: params.assetClass,
      pricingTicker: params.pricingTicker ?? null,
    }),
  });
  const data = (await res.json().catch(() => null)) as
    | (PositionHistoryExtendResult & { error?: string })
    | null;
  if (!res.ok || !data) {
    throw new Error(data?.error ?? "Could not extend price history.");
  }
  return {
    inserted: data.inserted ?? 0,
    source: data.source ?? "none",
    purgedBookRows: data.purgedBookRows ?? 0,
  };
}
