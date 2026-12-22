/** Client fetch for a closed-round chart — stored tape + overlay events. */

import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type ClosedRoundChartPayload = {
  priceHistory: { date: string; close: number }[];
  quoteCurrency?: string | null;
  chartEvents: {
    id: string;
    transactionDate: string;
    transactionType: string;
    quantity: string;
    price: string | null;
    amountEur?: string | null;
    currency?: string | null;
    notes?: string | null;
  }[];
};

export async function fetchClosedRoundChartClient(params: {
  symbol: string;
  accountId: string;
  openDate: string;
  closeDate: string;
}): Promise<ClosedRoundChartPayload> {
  const search = new URLSearchParams({
    symbol: params.symbol,
    accountId: params.accountId,
    openDate: params.openDate,
    closeDate: params.closeDate,
  });
  const res = await fetch(
    withHouseholdPersonQuery(`/api/reports/closed/round-chart?${search}`),
    { cache: "no-store" },
  );
  const data = (await res.json().catch(() => null)) as
    | (ClosedRoundChartPayload & { error?: string })
    | null;
  if (!res.ok || !data) {
    throw new Error(data?.error ?? "Could not load closed chart.");
  }
  if ("error" in data && data.error) {
    throw new Error(data.error);
  }
  return data;
}
