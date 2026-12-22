/** Client-safe React Query helpers for /ops/ai integration. */

import type { OpsAiIntegrationReport } from "@/lib/ops/ai-integration-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";

export const OPS_AI_INTEGRATION_QUERY_KEY = ["ops-ai-integration"] as const;

export async function fetchOpsAiIntegrationQuery(): Promise<OpsAiIntegrationReport> {
  const data = await fetchOpsReport<OpsAiIntegrationReport>(
    "/api/ops/ai-integration",
  );
  return data.report;
}
