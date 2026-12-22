/** Client-safe React Query helpers for /ops/etoro. */

import type { OpsEtoroConnectPlatformSummary } from "@/lib/ops/etoro-connect-ops-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";

export const OPS_ETORO_CONNECT_QUERY_KEY = ["ops-etoro-connect"] as const;

export type OpsEtoroConnectQueryData = {
  report: OpsEtoroConnectPlatformSummary;
};

export async function fetchOpsEtoroConnectQuery(): Promise<OpsEtoroConnectQueryData> {
  return fetchOpsReport<OpsEtoroConnectPlatformSummary>(
    "/api/ops/etoro-connect",
  );
}
