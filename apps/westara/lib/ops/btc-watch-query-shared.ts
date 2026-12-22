/** Client-safe React Query helpers for /ops/btc. */

import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import type { OpsBtcWatchPlatformSummary } from "@/lib/ops/platform-health-shared";

export const OPS_BTC_WATCH_QUERY_KEY = ["ops-btc-watch"] as const;

export type OpsBtcWatchQueryData = { report: OpsBtcWatchPlatformSummary };

export async function fetchOpsBtcWatchQuery(): Promise<OpsBtcWatchQueryData> {
  return fetchOpsReport<OpsBtcWatchPlatformSummary>("/api/ops/btc-watch");
}
