"use client";

import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { FleetPriceRefreshResponse } from "@/lib/captain/pricing/price-service";

export type ClientPriceRefreshResult = {
  message: string;
  holdingsUpdated: number;
  symbolsFetched: number;
  symbolsCached: number;
  symbolsFailed: number;
};

function summarizeRefresh(
  data: FleetPriceRefreshResponse,
): ClientPriceRefreshResult {
  return {
    message: data.message ?? "Fleet prices refreshed",
    holdingsUpdated: data.results.reduce(
      (sum, row) => sum + row.holdingsUpdated,
      0,
    ),
    symbolsFetched: data.results.reduce(
      (sum, row) => sum + row.symbolsFetched,
      0,
    ),
    symbolsCached: data.results.reduce(
      (sum, row) => sum + row.symbolsCached,
      0,
    ),
    symbolsFailed: data.results.reduce(
      (sum, row) => sum + row.symbolsFailed,
      0,
    ),
  };
}

export async function refreshFleetPrices(
  router: AppRouterInstance,
): Promise<ClientPriceRefreshResult> {
  const data = await captainFetchJson<FleetPriceRefreshResponse>(
    "/api/prices/refresh",
    { method: "POST" },
  );
  router.refresh();
  return summarizeRefresh(data);
}

export async function scanFleetMomentum(router: AppRouterInstance) {
  const data = await captainFetchJson<{
    message?: string;
  }>("/api/momentum/scan", { method: "POST" });
  // Call sites are staff-gated; push Radar only when the API succeeds (403 otherwise).
  router.push("/radar");
  router.refresh();
  return data.message ?? "Fleet scanned";
}
