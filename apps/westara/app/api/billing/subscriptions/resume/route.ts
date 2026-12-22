import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBillingSubscriptionRouteError } from "@/lib/billing/billing-route-errors";
import { resumeHouseholdSubscription } from "@/lib/billing/subscription-resume";

/** Resume a subscription the customer cancelled at period end (owner only). */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const result = await resumeHouseholdSubscription(userId);
    return NextResponse.json({ ok: true, ...result, requestId });
  } catch (error) {
    return mapBillingSubscriptionRouteError(error, {
      requestId,
      userId,
      route: "billing.subscriptions.resume",
      fallbackMessage: "Resume subscription failed.",
    });
  }
}
