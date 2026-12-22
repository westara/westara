import "server-only";

import type { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { REPORTS_PLAN_FEATURE } from "@/lib/captain/reports/reports-access-shared";
import { isSaaS } from "@/lib/deployment/mode";
import { EntitlementError, userHasFeature } from "@/lib/entitlements/access";
import { entitlementErrorPayload } from "@/lib/entitlements/error-json";

/**
 * Server gate for report pages and report APIs. Uses the data-scope household
 * (invited Familie members inherit the shared plan), like every feature gate.
 */
export async function canViewReports(userId: string): Promise<boolean> {
  if (!isSaaS()) return true;
  return userHasFeature(userId, REPORTS_PLAN_FEATURE);
}

/** 403 FEATURE_LOCKED response when reports are not in the plan, else null. */
export async function reportsLockedResponse(
  userId: string,
  requestId: string,
): Promise<NextResponse | null> {
  if (await canViewReports(userId)) return null;
  const payload = entitlementErrorPayload(
    new EntitlementError(
      "FEATURE_LOCKED",
      `Feature not available on your plan: ${REPORTS_PLAN_FEATURE}`,
      { feature: REPORTS_PLAN_FEATURE },
    ),
  );
  return jsonApiError(
    {
      error: payload.error,
      code: payload.code,
      requestId,
      feature: REPORTS_PLAN_FEATURE,
    },
    403,
  );
}
