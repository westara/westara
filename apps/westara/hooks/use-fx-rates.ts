"use client";

import { useQuery } from "@tanstack/react-query";

export type FxRatesResponse = {
  ok: boolean;
  baseCurrency: string;
  asOfDate: string;
  fetchedAt: string | null;
  stale: boolean;
  rates: Array<{
    fromCurrency: string;
    toCurrency: string;
    rate: number;
    asOfDate: string;
    source: string;
    fetchedAt: string;
    stale?: boolean;
  }>;
};

async function fetchFxRates(): Promise<FxRatesResponse> {
  const res = await fetch("/api/fx/rates");
  if (!res.ok) throw new Error("Failed to load FX rates");
  return res.json() as Promise<FxRatesResponse>;
}

export function useFxRates() {
  return useQuery({
    queryKey: ["fx-rates"],
    queryFn: fetchFxRates,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}
