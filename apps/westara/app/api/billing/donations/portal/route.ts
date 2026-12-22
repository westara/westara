import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBillingDonationRouteError } from "@/lib/billing/billing-route-errors";
import { createDonationPortalSession } from "@/lib/billing/donations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const result = await createDonationPortalSession(userId);
    return NextResponse.json({ ok: true, ...result, requestId });
  } catch (error) {
    return mapBillingDonationRouteError(error, {
      requestId,
      userId,
      route: "billing.donations.portal",
      fallbackMessage: "Could not open Stripe to end monthly support.",
    });
  }
}
