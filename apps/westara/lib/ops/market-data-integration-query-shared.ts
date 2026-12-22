/** Client-safe React Query helpers for /ops/market-data. */

import type { OpsMarketDataIntegrationReport } from "@/lib/ops/market-data-integration-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";

export const OPS_MARKET_DATA_INTEGRATION_QUERY_KEY = [
  "ops-market-data-integration",
] as const;

export type OpsMarketDataIntegrationQueryData = {
  report: OpsMarketDataIntegrationReport;
};

export async function fetchOpsMarketDataIntegrationQuery(): Promise<OpsMarketDataIntegrationQueryData> {
  return fetchOpsReport<OpsMarketDataIntegrationReport>(
    "/api/ops/market-data-integration",
  );
}
