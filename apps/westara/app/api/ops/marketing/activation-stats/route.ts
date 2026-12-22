import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { getMarketingActivationStats } from "@/lib/ops/activation-stats";
import {
  clampActivationStatsCohortDays,
  DEFAULT_ACTIVATION_STATS_COHORT_DAYS,
} from "@/lib/ops/activation-stats-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

/**
 * Marketing Ops — aggregate Einrichtung funnel (booleans only).
 * No balances, emails, or encrypted secrets in the payload.
 */
export async function GET(request: Request) {
  const access = await requireOpsApiAccess("billing:comped", {
    requestId: resolveRequestId(request),
  });
  if (access instanceof Response) return access;

  const url = new URL(request.url);
  const cohortDays = clampActivationStatsCohortDays(
    url.searchParams.get("days") ?? DEFAULT_ACTIVATION_STATS_COHORT_DAYS,
  );

  try {
    const stats = await getMarketingActivationStats({ cohortDays });
    return NextResponse.json({ stats });
  } catch {
    return NextResponse.json(
      { error: "Could not load activation stats" },
      { status: 500 },
    );
  }
}
