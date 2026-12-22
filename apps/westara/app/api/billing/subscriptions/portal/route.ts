import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBillingSubscriptionRouteError } from "@/lib/billing/billing-route-errors";
import { createCustomerPortalSession } from "@/lib/billing/subscriptions";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const result = await createCustomerPortalSession(userId);
    return NextResponse.json({ ok: true, ...result, requestId });
  } catch (error) {
    return mapBillingSubscriptionRouteError(error, {
      requestId,
      userId,
      route: "billing.subscriptions.portal",
      fallbackMessage: "Portal session failed.",
    });
  }
}
