/** Client-safe React Query helpers for Ops Cockpit. */

import type { OpsCockpitReport } from "@/lib/ops/ops-cockpit-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";

export const OPS_COCKPIT_QUERY_KEY = ["ops-cockpit"] as const;

export type OpsCockpitQueryData = { report: OpsCockpitReport };

export async function fetchOpsCockpitQuery(): Promise<OpsCockpitQueryData> {
  return fetchOpsReport<OpsCockpitReport>("/api/ops/cockpit");
}
