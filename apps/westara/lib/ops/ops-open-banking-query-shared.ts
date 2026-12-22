/** Client-safe React Query helpers for /ops/banking posture. */

import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import type {
  OpsOpenBankingPlatformSummary,
  OpsPlatformJobStatus,
} from "@/lib/ops/platform-health-shared";

export const OPS_OPEN_BANKING_QUERY_KEY = ["ops-open-banking"] as const;

export type OpsOpenBankingQueryData = {
  openBanking: OpsOpenBankingPlatformSummary | null;
  aisCronJob: OpsPlatformJobStatus | null;
};

export async function fetchOpsOpenBankingQuery(): Promise<OpsOpenBankingQueryData> {
  return fetchOpsJson<OpsOpenBankingQueryData>("/api/ops/banking");
}
